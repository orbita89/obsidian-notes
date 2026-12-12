---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/chat.rs
---
# Тесты — chat

Чат модуля social через настоящий WebSocket (`/ws`) и REST `/api/v1/social/chat…`. Запуск: `make test-one T=chat`. **22 теста**, 2883 строки. Фикстура `fixtures/catalog.sql` (dune-2021, люди, теги, премии), пользователи через `dev/login`; для вложений — временная папка (`Ctx::with_attachments`). Подробно о чате — [[Social — чат]], протокол — [[Realtime#Чат по WebSocket]].

## Покрытие по эндпоинтам/темам

### Отправка и чтение по WebSocket
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| message_sent_over_websocket_reaches_room_and_history | `chat.send` → `chat.sent` (client_id, trim body); событие `chat.message.created` гостю по subscribe и пользователю по интересу, автору — нет; история; «мои чаты» (unread=1, muted); `chat.read` → `chat.read_saved` + событие в `user:me`, unread=0; ответ `reply_to`; второе соединение закрывает первое кодом 4000 | [[Realtime#Чат по WebSocket\|WS chat.send/chat.read]], [[Social — API#Чат\|GET /chats]], [[Social — API#Чат\|GET /chat/{kind}/{slug}/messages]] |
| chat_errors_over_websocket | Ошибки: гость «not authenticated» (client_id возвращается), неизвестная комната/сущность, пустой и >2000 текст, reply_to из другой комнаты, chat.read чужой комнаты → not found; лимит частоты: 6-е за окно → «too many messages», retry_after=10 | [[Realtime#Чат по WebSocket\|WS chat.send]] |
| batched_messages_and_reads_reach_postgres_on_flush | `chat_batcher`: событие и ответ сразу, строки в БД после `flush`: счётчик комнаты, last_message, прочитанное автором, `chat.read` — одной транзакцией; REST-история совпадает с событием | [[Social — чат#Пакетная запись (chat_batcher)]] |

### Сообщения REST: правка, удаление, история, mute
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| edit_delete_mute_and_history_pages | PATCH: чужой 403, гость 401, автор 200 + `edited_at` + событие `chat.message.updated` (только id); DELETE: чужой 403, admin 204 + `chat.message.deleted`, повтор автором 204 без события; заглушка (body/author null), правка заглушки 400; GET несуществующего 404; mute PUT×2/DELETE 204, неизвестная сущность 404; страницы истории `limit`/`before`/`next_before`; limit=0 → 400, неизвестный slug → 404; удалённое и своё не считаются непрочитанными | [[Social — API#Чат\|/chat/messages/{id}]], [[Social — API#Чат\|/chat/{kind}/{slug}/mute]], [[Social — API#Чат\|…/messages]] |

### Виды комнат
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| person_and_tag_rooms | Интересы к людям/тегам (PUT идемпотентен, GET чужой 404, неизвестный 404); автоподписка `person:` при auth и `tag:` на лету (`interest.added`); сообщения в эти каналы; «мои чаты» трёх видов и порядок; история `/chat/person/…`; неизвестный вид 404, `tag:nope` ошибка; DELETE интереса снимает подписку (`interest.removed`) | [[Social — API#Интересы\|/people\|tags/{slug}/interest]], [[Social — чат#Виды комнат]] |
| room_info_for_viewer | Панель `GET /chat/{kind}/{slug}`: гостю `me:null`, счётчики 0 без комнаты; вошедшему member/muted/unread/last_read_id; messages_count/24h, members_count по интересу; 404 на неизвестную сущность и вид; `joined` в `/chat/rooms` (null гостю, false/true) | [[Social — API#Чат\|GET /chat/{kind}/{slug}]], [[Social — API#Чат\|GET /chat/rooms]] |
| award_chat_rooms | Комнаты премии/церемонии: kind award / award_edition, гостю me:null; 404 на неизвестную премию/год; membership у entity → 400; вступление заводит комнату; канал `award:oscar-2024`, событие с kind; «мои чаты» ведут на премию; выход убирает из чатов, история остаётся | [[Social — API#Чат\|/chat/award/{slug}/membership]] |

### Комнаты площадки и свои комнаты
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| admin_rooms | POST admin: user 403, кривой slug 400 (5 вариантов), 201 + trim title, повтор 409; список (системные первыми, total), GET по slug/404; membership PUT×2 → `interest.added` с room_id один раз; сообщение в `room:`; «мои чаты» custom counts; канал при новом auth; PATCH → `chat.room.updated`, description "" → null; выход → `interest.removed`; DELETE 204, повтор 404; отправка в удалённую — ошибка | [[Social — API#Чат\|/admin/chat/rooms[/{slug}]]], [[Social — API#Чат\|/chat/rooms/{slug}/membership]] |
| system_rooms | 5 системных комнат первыми у всех, joined, members_count = числу пользователей, owner null; гость читает; вступить 204 без записи; выйти/править/удалить/пожаловаться 403 — и админу через /admin тоже 403; канал подписан при auth | [[Social — чат#Виды комнат]] |
| hidden_system_rooms | PUT/DELETE `/hidden` идемпотентны, скрывает только у себя; комната работает (панель, история, отправка, канал); `hidden` null гостю; несистемную скрыть 400, неизвестную 404, гость 401 | [[Social — API#Чат\|/chat/rooms/{slug}/hidden]] |
| own_rooms | Своя комната: гость 401, 201 с owner, автор сразу участник; занятый/зарезервированный slug 409, кривой 400; суточный лимит → 429 `rate_limited` + retry_after; чужую 403; жалоба: повтор без дубля, reason 400, `/admin/chat/rooms/reports` admin/403; владелец правит/удаляет; удаление освобождает лимит; админ правит/удаляет чужую | [[Social — API#Чат\|/chat/rooms]], [[Social — чат#Свои комнаты и жалобы]] |
| room_activity_and_sort | messages_24h, last_message_at, `?sort=active\|members\|new` и по умолчанию; неизвестный sort 400 | [[Social — API#Чат\|GET /chat/rooms]] |
| rooms_channel_reports_catalog_changes | Канал `rooms`: `chat.room.created/updated/deleted` с room_id | [[Realtime#Каналы]], [[События (EventBus)#Все события (social)]] |

### Упоминания и поиск
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| mentions_notify_named_users | `@username` → `chat.mention` в `user:me` с сообщением; себя и несуществующих пропускает | [[Social — чат#Упоминания]] |
| search_rooms_messages_and_users | `/chat/rooms?q=` по названию/описанию/части слова, системные, q>100 → 400; `/chat/search`: только свои комнаты, морфология, гостю с room 200 / без room 401, курсор `before`, пустой q/limit=0/кривой room 400, неизвестная room 404, удалённое не находится; `/users?q=` и 400 на пустой q/limit=0 | [[Social — API#Чат\|GET /chat/search]], [[Social — чат#Поиск]], `GET /users?q=` ⚠ нет в доке |

### Личные переписки и блокировки
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| direct_messages | PUT `/users/{u}/dm`: kind dm, событие `dm.created` собеседнику только при создании; себе 400, нет пользователя 404; отправка/история по `dm:<id>`; третьему и гостю 404, чужой канал не подписать; «мои чаты» у обоих; DELETE `/chat/dm/{id}` убирает у себя, новое сообщение возвращает; чужую — 404 | [[Social — API#Чат\|/users/{username}/dm]], [[Social — чат#Личные переписки]] |
| blocking_closes_direct_messages | Блок: открыть/писать нельзя обоим (403 `blocked`, WS forbidden), общий канал работает; профиль blocked/blocked_by (гостю null); поиск людей скрывает в обе стороны; `/users/blocked`; снятие возвращает dm; себя 400 | [[Social — API#Чат\|/users/{username}/block]] |
| dm_policy_controls_who_writes_first | `dm_policy` all/none/following: 403 `dm_closed`, following после подписки 200; существующая переписка не закрывается; кривое значение 400 | [[Social — API#Чат\|/users/me/chat-settings]] |
| dm_send_read_and_mute | Регрессия 500 (CHECK): send, read, mute, reply, правка в dm | [[Social — чат#Личные переписки]] |

### Вложения
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| chat_attachments | Не картинка 400 `not_an_image`, гость 401; ужатие до 1600; до отправки видит только автор (чужому 404); сообщение без текста; после отправки видят все и гость; в истории; повтор/чужое → `unknown_attachment`; удаление сообщения стирает файл; пустое без вложения — ошибка | [[Social — API#Чат\|/chat/attachments]], [[Social — чат#Вложения]] |
| dm_attachment_is_private | Вложение dm видят только двое; посторонний и гость 404 | [[Social — чат#Вложения]] |
| orphan_attachments_are_cleaned_up | Уборка: свежие не трогает, старые неотправленные удаляет (регрессия `make_interval`) | [[Social — чат#Вложения]] |

## Тестовые данные
- **Фикстура** `fixtures/catalog.sql`: комнаты сущностей `entity:dune-2021` (константа `ROOM`), `entity:dune-part-two-2024`, людей `person:denis-villeneuve`, тегов `tag:sci-fi`; премии `award:oscar` (`awards` из миграции/вставки в тесте).
- **Пользователи**: `dev/login` с ролями `user`/`admin` (alice, bob, carol); `interest(user, slug)` — PUT интереса (чтобы стать участником системной комнаты).
- **WS-клиент** на случайном порту: `client()`, `authed(user)`, `send/next/expect/event/silent/expect_close(code)`, `say(body)` = `{"type":"chat.send","room":ROOM,"body":..., "client_id":"c1"}`; `request/reply_to` ждут конкретный ответ.
- **Вложения**: `with_attachments(pool, dir)` — временный каталог `std::env::temp_dir()/nexus-attach-<uuid>`; `upload(bytes, user)`, `file(status, path, user)`.
- **Батчер**: `ctx.state.chat.flush()` и прямые SELECT из `chat_messages`/`chat_reads` (`batched_messages_and_reads_reach_postgres_on_flush`).
- **Граничные/невалидные**: body `"я".repeat(2001)` (лимит 2000 символов), `"  "`; комната `thread:1`, `entity:nope`, `tag:nope`; `reply_to`/`chat.read` на сообщение из другой комнаты; гость шлёт `chat.send`; поиск `q` = `"я".repeat(101)` → 400; slug комнаты админа `cyberpunk-fans` (дубль 409, невалидные slug 400), title `" Киберпанк "` (trim).
- **В ответе**: `message` (id, body, author, reply_to, `client_id` эхо), `room_info` `{"member","muted","unread","last_read_id"}`, `{"kind":"entity","target_id","message_id"}` для `chat.message.updated/deleted`.

## Что ещё покрыть
- **P1** `sigterm_flushes_chat_batcher` — отправить 10 сообщений, послать shutdown-сигнал приложению (graceful), проверить все 10 в `chat_messages` и `chat_reads`.
- **P1** `batcher_flushes_at_50_messages` — 50 сообщений без ожидания → запись в PG до истечения 1 с; 51-е — в следующей пачке.
- **P1** `rest_history_sees_unflushed_messages` — сразу после `chat.send` `GET /chat/{kind}/{slug}/messages` содержит сообщение (REST вызывает `flush()`).
- **P1** `dm_is_private_to_participants` — посторонний: `GET /chat/dm/{id}`, mute, history, вложение → 404, события dm не приходят.
- **P1** `attachment_too_large_and_rate_limited` — `file_too_large` 400, лимит частоты 429; поддельный content-type → 400.
- **P1** `blocked_user_cannot_send_over_ws` — admin set_status blocked при открытом WS: `chat.send` → error.
- **P2** `parallel_dm_open_creates_one_dialog` — два одновременных `POST /chat/dm` между alice/bob → один диалог (уникальный индекс пары).
- **P2** `dm_update_delete_events` — `chat.message.updated/deleted` в dm-канале, data только id.
- **P2** `chat_settings_patch_requires_auth` — PATCH `/users/me/chat-settings` гостем 401, невалидная политика 400.
- **P2** `history_pagination_edges` — `limit=0`/`101` 400, `before` несуществующего id, пустая комната.
- **P2** `room_delete_cascades_messages_reads` — удаление своей/админской комнаты: `chat_messages`, `chat_reads`, участники удалены каскадом; WS-подписчики получают событие.
- **P2** `unicode_body_counts_chars` — 2000 эмодзи/ZWJ → ок, 2001 → error; NUL/управляющие символы отклоняются или экранируются.
- **P2** `award_room_membership_whole_award` — `/chat/award/oscar` join/leave целиком.
- **P2** `report_room_twice_is_idempotent` — повторная жалоба на комнату не дублируется, `list_reported` только admin (403 user).
- **P3** `search_messages_unicode_and_empty_q` — `q=""` → 400/пусто, `ё`/`е`, эмодзи.
- **P3** `mute_unmute_idempotent_dm` — повторный mute/unmute 204.

### Нагрузочные сценарии
- k6 WS: 300 клиентов в одной комнате, каждый 1 сообщение/5 с (60 msg/s) → fan-out 18 000 доставок/с; метрика p95 доставки < 250 мс, CPU < 85 % (2 ядра), RSS < 1,5 ГБ, пачки батчера ≤ 50.
- `GET /chats` (непрочитанные по 50 комнатам): 50 RPS, p95 < 120 мс.
- `GET /chat/search?q=` (FTS): 20 RPS, p95 < 300 мс.
- `POST /chat/attachments` 1 МБ изображения: 2 RPS, p95 < 1,5 с, без роста памяти.
- Шторм перезапуска: SIGTERM под нагрузкой 60 msg/s — потеряно 0 сообщений (flush), время остановки < 5 с.

## Оценка
- **Нужен ли:** сюита ценная — это единственное покрытие чата (горячий путь прода). Тесты длинные «сценарии» (по 100–200 строк), при падении трудно понять причину — кандидаты на разбиение: `own_rooms`, `search_rooms_messages_and_users`, `edit_delete_mute_and_history_pages`. Дублирование небольшое: проверка «одно соединение на пользователя / код 4000» есть в `message_sent_over_websocket…`, `admin_rooms` и в [[Тесты — realtime]] (`new_connection_of_user_replaces_old_one`) — в chat можно убрать. Устаревших (Meili/Redis) нет.
- **Дыры:**
  - `DELETE /chat/{kind}/{slug}/membership` для премии проверен, но `/chat/award/oscar` (премия целиком) — только GET.
  - `GET /users/me/chat-settings` проверен, PATCH гостем (401) — нет.
  - `GET /chat/dm/{id}` и `/chat/dm/{id}/mute` для постороннего (404) — нет.
  - Вложения: `file_too_large` и лимит частоты загрузки не проверены.
  - Сбой `chat_batcher` при SIGTERM (flush при остановке) — нет теста.
  - События `chat.message.updated/deleted` в dm-канале не проверены.
  - `GET /users?q=` в Social — API отсутствует (⚠ нет в доке).
- **Нагрузочные кандидаты:** WS `chat.send` → рассылка (fan-out) + `chat_batcher` (50 сообщ./1 с на 2 ГБ сервере), `GET /chats` (непрочитанные по всем комнатам), `GET /chat/{kind}/{slug}/messages`, `GET /chat/search` (FTS), `/chat/attachments` (перекодирование картинок — CPU).
