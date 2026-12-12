---
tags: [nexus, backend, social, chat]
module: social
source: .docs/backend/social.md (chat sections), modules/social/src/{chat,chat_batcher,rooms,dm,attachments}.rs
updated: 2026-12-05
---
# Social — чат

↩ [[Social — обзор]] · [[Social — таблицы]] · [[Social — API#Чат]] · [[Realtime]]

> [!info] Схема работы
> Отправка (`chat.send`) и «прочитано» (`chat.read`) идут по **WebSocket** через [[Realtime]], который вызывает трейт `shared::directory::Chat` (реализация `social::chat::PgChat`, `state.chat`). История, поиск, настройки, комнаты — REST `social`. Сообщения хранятся навсегда.

## Виды комнат
| Вид (`kind`) | Канал | Как появляется | Участие |
|---|---|---|---|
| `entity` | `entity:<slug>` | на каждую сущность | интерес к сущности |
| `person` | `person:<slug>` | на каждого человека | интерес к человеку |
| `tag` | `tag:<slug>` | на каждый тег | интерес к тегу |
| `award` (внутри `award` / `award_edition`) | `award:<slug>` | при первом вступлении/сообщении | `chat_room_members` |
| `room` — системная | `room:<slug>` | только миграцией: `general`, `movies`, `series`, `books`, `games` | все пользователи (строк нет) |
| `room` — основная | `room:<slug>` | миграцией: `releases`, `what-to-watch`, `what-to-read`, `classics`, `scifi-fantasy`, `horror`, `detectives`, `anime`, `indie`, `offtop` | `chat_room_members`, можно выйти |
| `room` — своя | `room:<slug>` | `POST /chat/rooms` (пользователь) или `/admin/chat/rooms` | `chat_room_members` |
| `dm` | `dm:<id>` | `PUT /users/{username}/dm` | только двое |

`ChatRoom::{Entity, Person, Tag, Room, Award, AwardEdition, Dm}(id)`; у своих комнат и лички `target_id` = id самой комнаты.

## Таблицы чата
| Таблица | Колонки / ключи | Индексы и правила |
|---|---|---|
| `chat_rooms` | `id`; ровно одно из `entity_id`/`person_id`/`tag_id`/`slug`/`dm_user_a`/`award_id`/`award_edition_id` (CHECK `chat_rooms_one_target`, все UNIQUE); у своих `title` 1–100 (CHECK `chat_rooms_custom_title`), `description` ≤500, `slug` a-z0-9- 1–80; `created_by`, `owner_id` (SET NULL); `system`; `dm_user_a < dm_user_b` (CHECK `chat_rooms_dm_pair`); счётчики `messages_count`, `last_message_id/at` | `chat_rooms_owner_idx`, `chat_rooms_system_idx`, UNIQUE `chat_rooms_dm_idx`, `chat_rooms_dm_a_idx`/`_b_idx`, `chat_rooms_dm_started_idx`, GIN trgm `title`/`description` |
| `chat_messages` | `id` uuidv7 (задаёт приложение), `room_id`, `author_id`, `reply_to` (SET NULL), `body` ≤2000, `created_at`, `edited_at`, `deleted_at` | `chat_messages_room_idx` (`room_id`, `id DESC`), `_author_idx`, `_room_recent_idx` (частичный), FTS `chat_messages_body_fts` (`to_tsvector('russian', body)`) |
| `chat_reads` | PK (`user_id`, `room_id`), `last_read_id`, `updated_at` | назад не двигается (`GREATEST`) |
| `chat_mutes` | PK (`user_id`, `room_id`) | события приходят, уведомления не показываются |
| `chat_room_members` | PK (`user_id`, `room_id`) | (`user_id`, `created_at DESC`), `room_id` |
| `chat_room_reports` | PK (`room_id`, `user_id`), `reason` | повтор — `ON CONFLICT DO UPDATE` |
| `chat_room_hidden` | PK (`user_id`, `room_id`) | скрытие системных и лички из «Моих чатов» |
| `chat_attachments` | `id`, `user_id`, `message_id` UNIQUE (NULL — не отправлено) | см. ниже |
| `user_blocks` | PK (`user_id`, `blocked_id`), CHECK not self | `blocked_id` |
| `user_chat_settings` | `user_id` PK, `dm_policy` all/following/none | строка по требованию |

Тюнинг хранения (`20261219100000_db_tuning_chat.sql`): `chat_rooms`, `chat_reads` — `fillfactor = 90`, autovacuum/analyze scale 0.05; `chat_messages` — insert scale 0.05; там же `pg_stat_statements`.

## Пакетная запись (chat_batcher)
```mermaid
sequenceDiagram
    participant C as Клиент (WS)
    participant R as realtime
    participant P as PgChat (social)
    participant B as Batcher
    participant DB as PostgreSQL
    C->>R: chat.send
    R->>P: Chat::send
    P->>P: id = Uuid::now_v7, created_at, проверки из памяти
    P-->>R: событие chat.message.created (сразу)
    P->>B: в очередь
    B->>DB: одна транзакция на 50 сообщений или 1 с
```
- Константы `BATCH_SIZE = 50`, `FLUSH_EVERY = 1 s`; переопределяются env `CHAT_BATCH_SIZE`, `CHAT_FLUSH_MS` (читаются один раз) — **проверено в коде**.
- В памяти `PgChat`: комната → `chat_rooms.id`, пара лички, автор (60 с), последние 4096 сообщений (для `reply_to` и `chat.read`), счёт частоты.
- Транзакция пачки: `INSERT … FROM UNNEST` в `chat_messages` (`reply_to` на исчезнувшее → NULL); агрегат в `chat_rooms` (`messages_count + n`, `last_message_*` через `GREATEST`); upsert `chat_reads` (автор прочитал своё + `chat.read`); `DELETE` из `chat_room_hidden` у собеседника в личке.
- Ошибка пачки → повтор по одному, незаписанное — в лог.
- С вложением — прямая транзакция (сначала `flush`).
- REST: middleware `flush_chat_before_social` (`app/src/lib.rs`) зовёт `state.chat.flush()` перед каждым запросом `/api/v1/social/*` (пустая очередь — бесплатно).
- SIGTERM: WS закрываются кодом 1012, очередь дописывается (`app/src/main.rs`, таймаут 10 с).

> [!warning] Принятый риск
> Падение процесса теряет сообщения последней ~1 с (решение пользователя 2026-11-26; слабый сервер 2 ГБ / 2 ядра, без Redis).

## Правила
- Текст 1–2000 (`MAX_CHAT_BODY`, обрезка пробелов); с вложением текст необязателен.
- Не больше 5 сообщений за 10 с (`RATE_MESSAGES`, `RATE_WINDOW_SECS`, счёт в памяти — экземпляр один) → 429.
- `reply_to` — неудалённое сообщение той же комнаты.
- Непрочитанные — чужие неудалённые новее `last_read_id`, до 100 (`MAX_UNREAD`).
- Правка/удаление по REST → `chat.message.updated` / `deleted` (только id; перечитать `GET /chat/messages/{id}`).

## Свои комнаты и жалобы
- Лимиты: `MAX_OWNED_ROOMS` = 5 живых (409 `room_limit`), `MAX_ROOMS_PER_DAY` = 3 (429 + `Retry-After`).
- `RESERVED_SLUGS`: `general`, `movies`, `series`, `books`, `games`, `admin`, `api`, `new`, `search`, `chat` → 409 `slug_taken` (админу доступны).
- Системные: создать/покинуть/изменить/удалить/пожаловаться — 403 `room_is_system`; `members_count` = `UserDirectory::count()`.
- Скрыть (`/chat/rooms/{slug}/hidden`) можно только системную, иначе 400. Скрытая не приходит в `GET /chats`, но подписка и упоминания остаются.
- Каталог комнат: `GET /chat/rooms?sort=active|members|new` (системные первыми; `active` = `messages_24h` + `last_message_at`, подзапрос по частичному индексу). События `chat.room.created/updated/deleted` в канал `rooms` (подписка вручную).

## Упоминания
`chat::mentions`: `@` — начало, если перед ним не буква/цифра; имя `[a-zA-Z0-9_]` ≤32; дубли схлопываются, регистр не важен. Один `UserDirectory::by_usernames`, каждому найденному кроме автора — `chat.mention` в `user:`. Непрочитанное не трогает.

## Поиск
Всё на PostgreSQL (решение 2026-10-23).
- Комнаты: `GET /chat/rooms?q=` (≤100), `ILIKE` по `title`/`description`, порядок `similarity(title, q)`; `%`, `_`, `\` буквальны.
- Сообщения: `GET /chat/search` (≤100), `websearch_to_tsquery('russian', …)`; `room=<kind>:<slug>` — одна комната (гостю можно), без `room` — все мои чаты (нужен вход); курсор `before`.
- Пользователи: `GET /users?q=` через `UserDirectory::search` с `exclude` (блокировки).

## Личные переписки
- Доступ только двоим: для остальных **404, не 403** (`dm::visible` в `chat::room_by_slug`; отправку проверяет `dm::peer_of`). Realtime не даёт подписаться на чужой `dm:` (`Chat::dm_member`), свои подписывает сам (`Chat::dm_room_ids`, по `dm.created`).
- `dm_policy`: `all` — любой с подтверждённым email (иначе 403 `email_not_verified`), `following` — те, на кого собеседник подписан, `none` — 403 `dm_closed`. Проверяется при создании.
- `MAX_NEW_DMS_PER_DAY` = 20 (429 + `Retry-After`).
- Блокировка односторонняя, без уведомления, закрывает личку в обе стороны (`dm::check_not_blocked` при открытии и каждой отправке), общие каналы не трогает.
- «Убрать у себя» — `chat_room_hidden`; новое сообщение снимает скрытие у получателя.

## Вложения
- Два шага: `POST /chat/attachments` → `id`, затем `chat.send` с `attachment_id` (`attachments::attach` в транзакции; чужое/использованное — 400 `unknown_attachment`).
- Файл всегда пережимается в WebP (`reencode`, `MAX_SIDE` = 1600, `MAX_SOURCE_SIDE` = 10000 по заголовку, `spawn_blocking`): нет EXIF/GPS, защита от бомб.
- `MAX_UPLOAD_BYTES` = 2 МБ (`file_too_large`), `RATE_UPLOADS` = 10 за 600 с.
- Раздаёт приложение с проверкой доступа как к сообщению; заголовки `image/webp`, `nosniff`, `inline`, `immutable`.
- Диск: `ATTACHMENTS_DIR` (`data/attachments`, в docker `/var/lib/nexus/attachments`), `<2 символа id>/<id>.webp`; сироты старше `ORPHAN_LIFETIME_HOURS` = 1 убирает `cleanup_orphans` при старте.

## Расхождения и уточнения
- [[Social — роадмап]] источника всё ещё называет «жалобы» и «вложения» планами — они реализованы (этапы 4 и 9). Бан в комнате и «печатает…» — действительно нет.
- `<deps>` источника перечисляет у `Chat` только `send`, `read`, `room_by_slug`, `room_slugs`; в коде есть и `flush`, `dm_member`, `dm_room_ids` (упомянуты в разделах таблиц).
- Виды `award`/`award_edition` в `ChatRoom` в описании `<deps>` источника не перечислены.
