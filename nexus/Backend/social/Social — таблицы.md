---
tags: [nexus, backend, social, database]
module: social
source: .docs/backend/social.md <tables>, migrations/*.sql
updated: 2026-12-05
---
# Social — таблицы

↩ [[Social — обзор]] · [[Social — API]] · [[Social — чат]] · [[Backend — архитектура]]

> [!info] Общие соглашения
> PK `uuid DEFAULT uuidv7()`; `created_at`/`updated_at timestamptz`, `updated_at` — триггер `set_updated_at()`; FK `ON DELETE CASCADE`. FK на чужие таблицы (`users`, `entities`, `people`, `tags`, `awards`, `award_editions`) есть, но данные за ними читаются только через справочники ([[Social — события и зависимости]]).

## ER-диаграмма (основное)
```mermaid
erDiagram
    users ||--o{ reviews : writes
    entities ||--o{ reviews : about
    reviews ||--o{ review_votes : has
    reviews ||--o{ review_comments : has
    users ||--o{ follows : follower
    users ||--o{ collections : owns
    collections ||--o{ collection_items : contains
    entities ||--o{ collection_items : in
    collections ||--o{ collection_links : related
    collections ||--o{ collection_comments : discussion
    collections ||--o{ collection_reactions : has
    collections ||--o{ collection_likes : has
    collections ||--o{ collection_slug_history : old_slugs
    forum_threads ||--o{ forum_thread_entities : about
    entities ||--o{ forum_thread_entities : in
    forum_threads ||--o{ forum_posts : has
    forum_posts ||--o{ forum_posts : reply
    users ||--o{ user_interests : follows_entity
    users ||--o{ user_person_interests : follows_person
    users ||--o{ user_tag_interests : follows_tag
    chat_rooms ||--o{ chat_messages : has
    chat_rooms ||--o{ chat_reads : read_state
    chat_rooms ||--o{ chat_mutes : muted
    chat_rooms ||--o{ chat_room_members : members
    chat_rooms ||--o{ chat_room_reports : reports
    chat_rooms ||--o{ chat_room_hidden : hidden
    chat_messages ||--o| chat_attachments : image
    chat_messages ||--o{ chat_messages : reply_to
    users ||--o{ user_blocks : blocks
    users ||--o| user_chat_settings : dm_policy
    users ||--o| user_state : version
    users ||--o| user_reputation : score
```
Без связей на схеме: `comments` (полиморфная цель без FK), `entity_reactions`, `entity_likes`, `entity_marks`, `entity_notes`, `person_*`, `user_likes`, `book_annotations`.

## Репутация
### `user_reputation` — «карма»
Миграция `20261120100000_social_reputation.sql`. Не счётчик на триггерах, а полный пересчёт раз в сутки.

| Колонка | Тип | Ограничения | Описание |
|---|---|---|---|
| `user_id` | uuid | PK, FK → users CASCADE | |
| `score` | integer | NOT NULL, ≥ 0 | Балл вместе со стартовыми 30 |
| `parts` | jsonb | NOT NULL, default `{}` | Разбивка: `{"profile_likes":3,"review_likes":12,"collection_reactions":2}` |
| `computed_at` | timestamptz | NOT NULL | |

- Веса (`social::reputation`): `BASE = 30`; лайк профиля (`user_likes`) — 2; лайк чужой рецензии (`review_votes.value = 1`) — 1; реакция на коллекцию — 1. Дизлайки не вычитаются; лайки людей каталога в карму не идут.
- Строка есть только у тех, у кого есть слагаемые; пересчёт удаляет строки с `computed_at < now()` — `users` не читается.
- Пересчёт: один запрос, фоновая задача раз в сутки (`reputation::spawn`, первый проход сразу после старта) под `pg_try_advisory_lock`; вручную — `POST /admin/reputation/recalc`.
- Индексы: (`score DESC`, `user_id`), `computed_at`.

## Подписки и лайки профилей
### `follows`
`follower_id`, `followee_id` (PK, оба FK → users CASCADE), `created_at`. CHECK `follower_id <> followee_id`. Индексы: PK, `followee_id`.

### `user_likes`
Миграция `20261119100000`. `user_id`, `liked_id` (PK), `created_at`. CHECK `user_likes_not_self`. Индекс (`liked_id`, `created_at DESC`). Дизлайка нет.

## Рецензии
### `reviews`
| Колонка | Тип | Ограничения | Описание |
|---|---|---|---|
| `id` | uuid | PK | |
| `user_id` | uuid | FK → users | Автор |
| `entity_id` | uuid | FK → entities | |
| `rating` | smallint | 1–10 или NULL | |
| `body` | text | ≤ 10 000 | |
| `is_spoiler` | boolean | default false | миграция `20261014100000` |
| `likes_count`, `dislikes_count` | bigint | ≥ 0 | триггер `review_votes_count` |
| `comments_count` | bigint | ≥ 0 | триггер `review_comments_count` (без удалённых) |
| `created_at`, `updated_at` | timestamptz | | `updated_at` — только при правке `rating`, `body`, `is_spoiler` |

UNIQUE (`user_id`, `entity_id`); нужна оценка или текст. Индексы: (`entity_id`, `created_at DESC`), (`user_id`, `created_at DESC`) (`20261008100000_social_indexes.sql`).

### `review_votes`
Миграция `20261014110000`. PK (`review_id`, `user_id`), `value` ∈ {1, −1}, `created_at`. За свою рецензию — нельзя (код). Индекс `user_id`.

### `review_comments`
Миграция `20261014120000`. `id`, `review_id`, `author_id`, `body` 1–2000, `deleted_at` (мягкое удаление). Плоский список. Частичный индекс (`review_id`, `created_at`) для неудалённых.

## Реакции и лайки
| Таблица | Ключ | Особенности |
|---|---|---|
| `entity_reactions` | PK (`entity_id`, `user_id`, `emoji`) | Любое эмодзи (`octet_length` 1–64, `validate::emoji`); ≤ `MAX_ENTITY_EMOJI` = 30 разных у произведения (иначе 409 `reaction_limit`, счёт в той же транзакции). Миграции `20261014130000` → `20261129100000` (`kind` → `emoji`, старые виды превращены в 🔥😢🤔😴). Индекс `user_id` |
| `entity_likes` | PK (`entity_id`, `user_id`) | Миграция `20261129110000`. Можно до выхода. Индекс `entity_likes_user_idx` (`user_id`, `created_at DESC`) |
| `collection_reactions` | PK (`collection_id`, `user_id`) | `kind` ∈ fire/sad/think/bored, одна на зрителя |
| `collection_likes` | PK (`collection_id`, `user_id`) | Миграция `20261121100000`. `value` ±1; счётчики — подзапросы (колонка трогала бы `collections.updated_at`). Индекс (`user_id`, `created_at DESC`) |
| `person_likes` | PK (`person_id`, `user_id`) | Индексы (`person_id`, `created_at DESC`), (`user_id`, `created_at DESC`) |
| `person_ratings` | PK (`person_id`, `user_id`) | Миграция `20261220100000`. `rating` 1–10; ISR `/people/{slug}`. Индекс `person_ratings_user_idx` |
| `person_reactions` | PK (`person_id`, `user_id`, `emoji`) | Миграция `20261222100000`. ≤30 разных; индекс `person_reactions_user_idx` |

## Комментарии
### `comments` — к произведениям, людям и студиям
Миграция `20261118100000`. `target_kind` ∈ entity/person/studio, `target_id` **без FK** (цели в трёх таблицах), `author_id`, `parent_id` → comments (корень той же цели), `body` 1–2000, `deleted_at`. Цель проверяется справочниками (`EntityDirectory`, `PersonDirectory`, `StudioDirectory`). Индексы: частичный (`target_kind`, `target_id`, `created_at`, `id`) для неудалённых; `parent_id`; частичный (`author_id`, `created_at DESC`) — «мои комментарии» и лимит частоты.

## Коллекции
Подробно о поведении — [[Social — лента и подборки#Коллекции]].

### `collections`
| Колонка | Тип | Ограничения / смысл |
|---|---|---|
| `id`, `user_id` | uuid | владелец |
| `title` / `description` | text | 1–200 / ≤ 2000 |
| `is_public` | boolean | default true |
| `featured_position` | integer | NULL или `is_public`; особая коллекция |
| `slug` | text | UNIQUE; CHECK `collections_slug_featured_check` — только у особой |
| `wallpaper_url`, `cover_url` | text | https ≤ 2048; CHECK `collections_style_featured_check` |
| `theme` | text | `^[a-z0-9-]{1,32}$` (код) |
| `wallpaper_mode` | text | `header` / `page`, default header |
| `wallpaper_dim` | smallint | 0–100 |
| `wallpaper_blur` | smallint | 0–20, default 0 |
| `effects` | boolean | default true |
| `accent_color` | text | `^#[0-9a-f]{6}$` |
| `header_mode` | text | `styled` / `plain` / `none` |
| `comments_locked` | boolean | default false |

Индексы: `user_id`; частичный `created_at` для публичных; частичный (`user_id`, `created_at DESC`) для публичных (лента, `20261011100000`); `collections_featured_idx` (`featured_position`, `created_at`); GIN `collections_title_trgm`.

### Связанные таблицы коллекций
| Таблица | Колонки | Индексы / правила |
|---|---|---|
| `collection_items` | PK (`collection_id`, `entity_id`), `position` default 0, `note` ≤ 1000, `added_at` | (`collection_id`, `position`), `entity_id`; ≤ 500 пунктов |
| `collection_links` | PK (`collection_id`, `related_id`), CHECK ≠; `position` 0..n без пропусков | `collection_links_order_idx`, `collection_links_related_idx`; ≤ 12 (`MAX_LINKS`); только публичные; под `FOR UPDATE` |
| `collection_comments` | `id`, `collection_id`, `author_id`, `parent_id` (корень), `body` 1–2000, `deleted_at` | `_collection_idx` (частичный), `_parent_idx`, `_author_idx`; лимит 5/мин; `comments_count` — подзапрос |
| `collection_slug_history` | `slug` PK, `collection_id` FK **SET NULL**, `created_at` | `_collection_idx`; триггер `collections_keep_slug` (BEFORE DELETE); выбор slug под `pg_advisory_xact_lock('collection-slug')` |

## Форум
### `forum_threads`
Миграция `20261009100000_social_forum.sql`. `id`, `author_id`, `title` 1–200, `body` 1–20 000, `is_locked`, `posts_count` (видимые), `last_post_at`, `edited_at`. Счётчики — в той же транзакции под блокировкой строки темы. Индексы: `created_at DESC`; `last_post_at DESC`; (`author_id`, `created_at DESC`); (`posts_count DESC`, `last_post_at DESC`, `id DESC`) — популярное в ленте.

### `forum_thread_entities`
PK (`thread_id`, `entity_id`), `position` smallint (первая — главная). 1–10 сущностей.

### `forum_posts`
`id`, `thread_id`, `author_id`, `parent_id` — составной FK (`thread_id`, `parent_id`) → (`thread_id`, `id`) `SET NULL (parent_id)`; `body` NULL только у заглушки; `deleted_at` ⇔ `body IS NULL`; `edited_at`.
- Без ответов — удаляется; с ответами — заглушка; осиротевшие заглушки удаляются вверх по ветке.
- Индексы: UNIQUE (`thread_id`, `id`); (`thread_id`, `created_at`); частичный `parent_id`; частичный `author_id` для неудалённых.

## Интересы
| Таблица | Ключ | Индексы |
|---|---|---|
| `user_interests` | PK (`user_id`, `entity_id`) | (`user_id`, `created_at DESC`), `entity_id` |
| `user_person_interests` | PK (`user_id`, `person_id`) | (`user_id`, `created_at DESC`), `person_id` (`people_in_use`) |
| `user_tag_interests` | PK (`user_id`, `tag_id`) | (`user_id`, `created_at DESC`) |
Лимит — 500 каждого вида (`MAX_INTERESTS`). Миграции `20261010100000`, `20261031100000`.

## Чат
Таблицы `chat_rooms`, `chat_messages`, `chat_reads`, `chat_mutes`, `chat_room_members`, `chat_room_reports`, `chat_room_hidden`, `chat_attachments`, `user_blocks`, `user_chat_settings` — подробно в [[Social — чат#Таблицы чата]].

## Личное
| Таблица | Колонки | Индексы / правила |
|---|---|---|
| `entity_marks` | PK (`entity_id`, `user_id`), `kind` ∈ later/done, `created_at`, `updated_at` | (`user_id`, `kind`, `created_at DESC`); миграция `20261014140000` |
| `entity_notes` | `id`, UNIQUE (`user_id`, `entity_id`), `body` ≤ 10 000 | (`user_id`, `created_at DESC`); `20261130100000` |
| `person_notes` | `id`, UNIQUE (`user_id`, `person_id`), `body` ≤ 10 000 | (`user_id`, `created_at DESC`); `20261205100000` |

### `book_annotations`
> [!tip] Нет в исходной LOD 2 — восстановлено по миграции `20261214100000_social_book_annotations.sql` и `annotations.rs`.

Закладки и выделения в читалке книг; видит только автор.

| Колонка | Тип | Ограничения |
|---|---|---|
| `id` | uuid | PK uuidv7 |
| `user_id` | uuid | FK → users CASCADE |
| `entity_id` | uuid | FK → entities CASCADE |
| `kind` | text | `bookmark` / `highlight` |
| `cfi` | text | EPUB CFI (точка или диапазон), 1–2000 |
| `text` | text | ≤ 2000; обязателен у highlight |
| `color` | smallint | 0–6; обязателен у highlight |
| `note` | text | ≤ 5000 |
| `chapter` | text | ≤ 300 |
| `fraction` | real | 0–1 |
| `created_at`, `updated_at` | timestamptz | триггер `book_annotations_set_updated_at` |

Индексы: `book_annotations_book_idx` (`user_id`, `entity_id`); `book_annotations_user_idx` (`user_id`, `created_at DESC`); UNIQUE `book_annotations_bookmark_uniq` (`user_id`, `entity_id`, `cfi`) WHERE bookmark. Лимит в коде: ≤ 5000 пометок на книгу (`MAX_PER_BOOK`). Триггер `book_annotations_bump_state` (INSERT/DELETE, миграция `20261225100000`). В ленту, репутацию и realtime не идут.

### `user_state` — версия «моего»
Миграция `20261220100000`. `user_id` PK, `version` bigint default 1, `updated_at`. Версия снимка `GET /users/me/state` (= `ETag`). Строку создаёт эндпоинт лениво; триггеры `social_bump_user_state()` только делают `version + 1`.

Триггеры `*_bump_state` (AFTER, FOR EACH ROW, INSERT/DELETE): `user_interests`, `user_person_interests`, `user_tag_interests`, `entity_marks` (+UPDATE OF kind), `entity_likes`, `person_likes`, `entity_reactions`, `entity_notes`/`person_notes` (+UPDATE OF body), `reviews` (+UPDATE OF rating), `person_ratings` (+UPDATE OF rating), `person_reactions`, `collection_likes` (+UPDATE OF value, `20261221100000`), `book_annotations` (`20261225100000`).

## Расхождения и уточнения
- **`book_annotations` отсутствует в `<tables>` источника** (упомянут лишь косвенно) — добавлен по миграциям; также в источнике не перечислен триггер `book_annotations_bump_state` в списке `*_bump_state`.
- Миграция `20261123100000_catalog_awards_model.sql` пересоздала модель премий каталога (`DROP TABLE IF EXISTS awards`); комнаты премий (`chat_rooms.award_id`, `award_edition_id`, `20261124100000`) ссылаются уже на новую модель — в источнике это не оговорено.
- `entity_reactions`: в разделе эндпоинтов источника остались строки старого API (`{"kind": "fire"}`); актуальная схема — эмодзи (см. [[Social — API#Расхождения и уточнения]]).
