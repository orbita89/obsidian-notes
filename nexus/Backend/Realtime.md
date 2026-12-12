---
tags: [nexus, backend, realtime, websocket, модуль]
источник: .docs/backend/realtime.md, libs/shared/src/events.rs
обновлено: 2026-12-05
---

# Realtime

Модуль `realtime` — часть [[Backend — архитектура]] проекта [[Nexus — главная]]. URL: `/ws` (WebSocket). Код: `modules/realtime/`. Статус: ✅.

Мгновенная доставка событий в браузер: новое в темах форума, по сущностям из интересов, ответы на свои сообщения, чат комнат и личные сообщения. **Своих таблиц нет** — это транспорт: данные создают другие модули (social), публикуют событие, realtime доставляет. Хаб каналов внутри процесса (экземпляр один, Redis нет).

## Зависимости
- `state.events` — `EventBus`: `subscribe_channel(Channel)` / `release(Channel)`, ёмкость канала 64.
- `state.entities`, `state.people`, `state.tags`, `state.awards` — slug ↔ id для каналов.
- `state.interests` — автоподписки (`entity_ids`, `person_ids`, `tag_ids`, `room_ids`, `award_ids`).
- `state.chat` — запись `chat.send` / `chat.read` (реализует social), `room_by_slug`, `room_slugs`, `dm_room_ids`, `dm_member`.
- Проверка токена — `shared::auth`, не модуль auth.

## Как доставляется событие

```mermaid
flowchart LR
    S[social: commit] -->|state.events.publish| H{{EventBus хаб<br/>HashMap Channel→broadcast}}
    H --> F1[Forward-задача канала] --> Q[очередь соединения 64]
    Q --> W[writer, OUTBOX 32] --> C((WebSocket клиент))
```

- Соединение подписано только на свои каналы (ручные, интересы, `user:me`), чужой поток не фильтрует.
- Событие нескольких каналов — один `Arc`; дубли отбрасываются (`Arc::ptr_eq` по последним 16) → клиент получает **одно** сообщение со всеми совпавшими `channels`.
- Переполнение OUTBOX (клиент не читает) → соединение закрывается. Отставание канала > 64 → `lagged`.
- `chat.send` — в отдельной задаче, ≤ 4 одновременно (`CHAT_IN_FLIGHT`); `chat.sent` и `chat.message.created` приходят в любом порядке. `chat.read` — в цикле соединения.

## Каналы

| Канал | Кто | Что приходит |
|---|---|---|
| `thread:<id>` | все | сообщения темы, изменение/закрытие/удаление темы (существование не проверяется) |
| `entity:<slug>` | все | новые темы о сущности, сообщения в них, рецензии, реакции, чат комнаты сущности |
| `person:<slug>` | все | чат комнаты человека |
| `tag:<slug>` | все | чат комнаты тега |
| `award:<slug>` | все | чат премии (`award:oscar`) или церемонии (`award:oscar-2024`) |
| `room:<slug>` | все | своя/системная комната: чат, `chat.room.updated/deleted` |
| `dm:<id>` | только двое участников | личная переписка; подписка сама после `auth` и по `dm.created` |
| `rooms` | все, только вручную | каталог комнат: `chat.room.created/updated/deleted` |
| `user:me` | после `auth`, сам | `reply.created`, `interest.added/removed`, `chat.mention`, `dm.created`, `chat.read` |
| интересы | после `auth`, сами | `entity:`/`person:`/`tag:`/`room:`/`award:` из интересов + все системные комнаты; меняются на лету по `interest.*` |

Неизвестная сущность/человек/тег/премия/комната → `error`. `unsubscribe` не трогает каналы интересов.

## Протокол

JSON с полем `type`; соединение открывается **гостем**.

### Клиент → сервер
| Сообщение | Ответ |
|---|---|
| `{"type":"auth","token":"<access>"}` | `authenticated` / `error` |
| `{"type":"subscribe","channels":[…]}` (всё или ничего) | `subscribed` / `error` |
| `{"type":"unsubscribe","channels":[…]}` | `unsubscribed` |
| `{"type":"ping"}` | `pong` |
| `{"type":"chat.send","room":"entity:<slug>","body":"…","reply_to":null,"attachment_id":null,"client_id":"tmp-1"}` | `chat.sent` / `error` (с тем же `client_id`) |
| `{"type":"chat.read","room":"…","message_id":"…"}` | `chat.read_saved` / `error` |

### Сервер → клиент
| Сообщение | Когда |
|---|---|
| `authenticated {user_id, expires_at, channels}` | после `auth` (`user:me` и интересы подписаны) |
| `subscribed` / `unsubscribed` | ответ |
| `event {event, channels, data}` | событие |
| `auth_expiring {expires_at}` | за минуту до истечения токена |
| `auth_expired {channels}` | токен истёк: личные каналы отключены, соединение гостевое |
| `lagged {missed}` | пропущены события — перечитать по REST |
| `chat.sent {client_id, room, message}` | сообщение принято |
| `chat.read_saved {room, message_id}` | прочитанное сохранено (другим соединениям — `chat.read` в `user:me`) |
| `error {error, retry_after?, client_id?}` | ошибка; лимит чата 5 сообщений / 10 с |
| `pong` | |

Пример события:
```json
{"type":"event","event":"post.created","channels":["thread:6f1c…"],
 "data":{"thread_id":"6f1c…","post_id":"9a02…","parent_id":null,"author_id":"…"}}
```

### Продление входа без разрыва
1. `auth_expiring` за минуту. 2. Клиент делает `POST /api/v1/auth/refresh` и шлёт новый `auth` в **то же** соединение — подписки сохраняются. 3. Не прислал → `auth_expired`, ручные `thread:`/`entity:` остаются. `auth` другим пользователем — смена пользователя. `logout` действует не позже истечения access-токена. См. [[Auth]].

## Чат по WebSocket

```mermaid
sequenceDiagram
    participant C as Клиент
    participant RT as realtime
    participant CH as state.chat (social)
    participant B as chat_batcher
    participant PG as PostgreSQL
    C->>RT: chat.send {room, body, client_id}
    RT->>CH: send()
    CH->>RT: EventBus chat.message.created (сразу, сообщение целиком)
    CH-->>RT: ChatMessage
    RT-->>C: chat.sent {client_id, message}
    CH->>B: в очередь
    B->>PG: пачкой (50 шт / 1 с, CHAT_BATCH_SIZE / CHAT_FLUSH_MS)
```

> [!warning] Принятый риск
> `chat.message.created` (без вложения) и `chat.read` публикуются **до записи в PG**; падение процесса теряет последнюю ~1 с (решение пользователя 2026-11-26). REST social перед чтением зовёт `state.chat.flush()`, SIGTERM тоже сбрасывает очередь. С вложением — обычный путь через commit.

## Лимиты и heartbeat (`modules/realtime/src/lib.rs`)

| Параметр | Значение |
|---|---|
| Ручных каналов на соединение | 200 (интересы и `user:me` не считаются) |
| Соединений на пользователя | 1 (`MAX_CONNECTIONS_PER_USER`): новое вытесняет старое кодом **4000** `replaced`; гости без ограничения |
| Размер сообщения от клиента | 16 КБ |
| Буферы сокета | чтение 4 КиБ, запись 4 КиБ, неотправленное ≤ 64 КиБ |
| Соединений на процесс | 5000 по умолчанию (`WS_MAX_CONNECTIONS`; prod-compose 20000); сверх — 503 до апгрейда. Простаивающее ~8–10 КБ |
| Исходящая очередь | 32 |
| Ping сервера | каждые 30 с; тишина > 60 с → закрытие 1001 |
| Коды закрытия | 1001 тишина, 1012 рестарт (переподключиться), 4000 заменено (НЕ переподключаться, «Подключиться здесь») |

nginx держит `/ws` до часа (`proxy_read_timeout 3600s`) — [[Docker и nginx]].

## Поведение клиента (фронт)
- Открыл тему — `subscribe thread:<id>`, ушёл — `unsubscribe`; на `event` — перечитать REST; на `lagged` и после переподключения — перечитать открытые экраны.
- В `nexus_web`: сокет только у открытой панели чата вошедшего, один на браузер (Web Lock + BroadcastChannel); гостю сокет не открывается; закрыли чат — сокет закрывается через 4 с; вкладка в фоне > 1 мин снимает подписки; переподключение 1…30 с ±50 %, ≤ 5 попыток подряд. См. [[Frontend — обзор]].

## Код
`lib.rs` (роутер, константы), `connection.rs` (цикл соединения, Forward, writer, chat.send, heartbeat, срок токена), `channels.rs` (имена каналов ↔ `Channel`, интересы, `chat_room`), `registry.rs` (одно соединение на пользователя, общий лимит). Тесты: `app/tests/realtime.rs`, `app/tests/chat.rs` (настоящий WS, `tokio-tungstenite`); ручная проверка `http/realtime.http`; нагрузка `scripts/ws-load.mjs`.

## Расхождения и уточнения
- Summary LOD 2 упоминает только `thread:`, `entity:`, `user:me`; фактический набор каналов шире (`person:`, `tag:`, `award:`, `room:`, `dm:`, `rooms`) — сверено с `shared::events::Channel`.
- В `<deps>` LOD 2 `state.chat` описан без `dm_room_ids`/`dm_member`, хотя DM-каналы их используют (есть в трейте `Chat`).
