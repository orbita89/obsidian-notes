---
tags: [nexus, backend, архитектура]
источник: .docs/backend/index.md, CLAUDE.md, documents/architecture.md, libs/shared/src/{state,directory,events}.rs
обновлено: 2026-12-05
---

# Backend — архитектура

Часть [[Nexus — главная]]. См. также [[Правила разработки]], [[События (EventBus)]], [[Стек и структура репозитория]].

## Модульный монолит

Один процесс (`app/`, бинарь `nexus`), код поделён на crate-модули по бизнес-задачам. Монтирование роутеров — только в `app/src/lib.rs`.

| Модуль | Base path | Владеет | Заметка |
|---|---|---|---|
| auth | `/api/v1/auth` | пользователи, вход, JWT, роли, профиль | [[Auth]] |
| catalog | `/api/v1/catalog` | сущности, люди, теги, студии, премии, поиск Tantivy (индекс `catalog` + слой Б), холодный архив, импорт книг | [[Catalog — обзор]] |
| social | `/api/v1/social` | рецензии, подписки, коллекции, форум, лента, интересы, чат | [[Social — обзор]] |
| realtime | `/ws` | WebSocket-каналы, доставка событий | [[Realtime]] |

```mermaid
flowchart TB
    app["app (bin nexus)<br/>build_app, AppState, CLI"]
    subgraph modules
        auth
        catalog
        social
        realtime
    end
    shared["libs/shared<br/>AppState · directory · events · auth · error · pagination · cache · isr · mail · tantivy"]
    app --> auth & catalog & social & realtime
    auth --> shared
    catalog --> shared
    social --> shared
    realtime --> shared
    auth -. "impl UserDirectory" .-> shared
    catalog -. "impl Entity/Person/Tag/Award/Studio Directory, EntityRatings" .-> shared
    social -. "impl InterestDirectory, Chat, PersonLikes, UserRatings" .-> shared
    social == "publish Event" ==> bus(("EventBus"))
    bus == "subscribe_channel" ==> realtime
    realtime -. "state.chat.send/read" .-> shared
    PG[(PostgreSQL 18)]
    TV[(Tantivy)]
    auth & catalog & social --> PG
    catalog --> TV
```

## Правила границ (жёсткие)

1. **Модули зависят только от `libs/shared`.** Другой модуль в `[dependencies]` — запрещено. Проверка: `make boundaries` → `scripts/check-module-boundaries.sh` (через `cargo metadata` + `jq` ищет рёбра `modules/* → modules/*`, валит CI).
2. **Только свои таблицы.** Нельзя SELECT/UPDATE/JOIN чужую таблицу (`users`, `entities`…). FK-колонки на чужие таблицы допустимы, но данные за ними — только через `shared::directory`.
3. **Проверка прав** (`AuthUser`, `AdminUser`, `Role`) — в `shared::auth`, модули её не переизобретают. `auth` только выдаёт токены.
4. **Батчи всегда**: `by_ids`/`by_slugs` — один запрос на список, без N+1. Новая потребность → новый метод справочника, не JOIN.
5. **Уведомления — только через EventBus**, никаких прямых вызовов чужого модуля.

> [!tip] Почему монолит
> Один инстанс на слабом сервере (2 ГБ / 2 ядра), без сетевых вызовов между сервисами, транзакции в одной БД. Границы держатся компилятором (нет зависимости — нет импорта) и скриптом boundaries. Выделение сервиса — когда понадобится.

## Справочники `shared::directory`

Все реализации — `Arc<dyn Trait>` в `AppState`.

| Поле `AppState` | Трейт | Методы | Реализует |
|---|---|---|---|
| `state.entities` | `EntityDirectory` | `by_slug`, `by_ids`, `by_slugs` → `EntityRef`; `kind_counts`; `overviews` | catalog |
| `state.users` | `UserDirectory` | `by_username` (только активные), `by_ids` (включая заблокированных), `by_usernames`, `search`, `is_verified`, `details` → `UserDetails{bio, stats_public, created_at}`, `count` | auth |
| `state.interests` | `InterestDirectory` | `entity_ids`, `person_ids`, `tag_ids`, `room_ids`, `award_ids`, `people_in_use`, `entities_in_use` | social |
| `state.ratings` | `EntityRatings` | `set`, `replace_all` (`RatingStats`) | catalog |
| `state.people` | `PersonDirectory` | `by_slug`, `by_ids` → `PersonRef` | catalog |
| `state.tags` | `TagDirectory` | `by_slug`, `by_ids` → `TagRef` | catalog |
| `state.awards` | `AwardDirectory` | `by_slug` (`oscar` / `oscar-2024`), `by_ids` → `AwardRoomRef` | catalog |
| `state.studios` | `StudioDirectory` | `by_slug`, `by_ids` → `StudioRef` | catalog |
| `state.chat` | `Chat` | `send`, `read`, `room_by_slug`, `room_slugs`, `dm_room_ids`, `dm_member`, `flush` | social (зовёт realtime) |
| `state.person_likes` | `PersonLikes` | `counts`, `mine`, `ratings`, `reactions` | social |
| `state.user_ratings` | `UserRatings` | `mine(user, entity_ids)` | social |

## AppState (`libs/shared/src/state.rs`)

```rust
pub struct AppState {
    pub config: Arc<Config>,
    pub db: PgPool,            // пул sqlx (в CLAUDE.md ошибочно `state.pool`)
    pub jwt: Arc<Jwt>,
    pub mailer: Mailer,
    pub cache: Cache,          // moka L1 + LocalStore
    pub isr: Isr,              // сигналы пересборки статики фронта
    pub entities, users, interests, ratings, chat, people, tags,
        awards, studios, person_likes, user_ratings,   // Arc<dyn …>
    pub events: EventBus,
    pub shutdown: CancellationToken,
}
```

Собирается в `AppState::new(config, db, mailer, directories)`; в тестах справочники подменяются фейками (`state.entities = Arc::new(Fake)`).

## EventBus — коротко

`shared::events::EventBus`: хаб `Mutex<HashMap<Channel, broadcast::Sender>>`, канал создаётся при первой подписке (ёмкость 64), удаляется, когда подписчиков нет. Событие `Event { kind, channels, data }` — `data` только id (исключения — чат). Публикация строго **после `tx.commit()`**. Единственный потребитель — `realtime`. Подробно → [[События (EventBus)]].

## Абстрактная сущность

Весь каталог — одна таблица `entities` (`kind`, `slug`, общие колонки, `metadata jsonb` с GIN, `external_ids jsonb`). Социальные таблицы ссылаются на `entities.id` и не знают тип. Новый тип = `ALTER TYPE entity_kind ADD VALUE …` + схема `metadata` в catalog. Правило **Flat First**: без новых M2M для описательных данных. Подробно → [[Catalog — обзор]].

## Поток запроса

```mermaid
sequenceDiagram
    participant B as Браузер
    participant N as nginx
    participant A as app (axum)
    participant P as PostgreSQL
    participant R as realtime (WS)
    B->>N: POST /api/v1/social/threads/{id}/posts
    N->>A: proxy_pass
    A->>A: AuthUser (shared::auth, JWT)
    A->>P: BEGIN … INSERT … COMMIT
    A->>A: state.events.publish(post.created)
    A-->>B: 201
    A->>R: broadcast по каналам thread:/entity:
    R-->>B: {"type":"event", ...} подписчикам
```

## Расхождения и уточнения
- CLAUDE.md называет пул `state.pool`; в коде поле **`state.db`** (`AppState.db: PgPool`, напр. `state.db.begin()` в social).
- Список справочников в CLAUDE.md неполный: в коде есть ещё `StudioDirectory`, `PersonLikes`, `UserRatings`, методы `UserDirectory::{by_usernames, search, is_verified, details, count}`, `InterestDirectory::award_ids`, `Chat::{dm_room_ids, dm_member}`, `EntityDirectory::kind_counts`.
- `Channel` в CLAUDE.md перечислен как `{Thread, Entity, Person, Tag, Room, User}`; в коде также `Award`, `AwardEdition`, `Dm`, `Rooms`.
- architecture.md упоминает справочники только `EntityDirectory`/`EntityRatings`/`UserDirectory` и Redis/Meilisearch — устарело.
