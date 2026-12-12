---
tags: [nexus, backend, events, eventbus]
источник: libs/shared/src/events.rs, .docs/backend/{auth,catalog,social,realtime}.md <events>
обновлено: 2026-12-05
---

# События (EventBus)

Часть [[Backend — архитектура]] проекта [[Nexus — главная]]. Доставка клиентам — [[Realtime]].

## Устройство

```rust
pub enum Channel { Thread(Uuid), Entity(Uuid), Person(Uuid), Tag(Uuid),
                   Award(Uuid), AwardEdition(Uuid), Room(Uuid), User(Uuid), Dm(Uuid), Rooms }
pub struct Event { pub kind: &'static str, pub channels: Vec<Channel>, pub data: /* json */ }
state.events.publish(event);
```

- Хаб в процессе: `Mutex<HashMap<Channel, broadcast::Sender>>`; канал создаётся при первой `subscribe_channel` (ёмкость 64), удаляется при `release` или неудачной отправке. Общий `subscribe()` (ёмкость 1024) — для тестов.
- **Единственный потребитель — `realtime`.**

> [!important] Правила
> 1. Межмодульные уведомления — **только** через EventBus; прямые вызовы чужого модуля запрещены.
> 2. Публиковать строго **после `tx.commit()`**; при ошибке — ничего.
> 3. `data` — **только id**: без текстов, имён, счётчиков; клиент перечитывает по REST. Так событие не устаревает, не раскрывает удалённое и не обходит права.
>
> Исключения: `chat.message.created` и `chat.mention` несут сообщение целиком; `chat.message.created` (без вложения) и `chat.read` публикуются сразу, до записи в PG (`social::chat_batcher`, 50 шт / 1 с).

## Кто публикует

| Модуль | Публикует? |
|---|---|
| auth | ❌ — остальные читают `UserDirectory`, следить за изменениями не нужно |
| catalog | ❌ — после правок вызывает напрямую обновление поискового индекса Tantivy (`search::update_index`) и ISR фронта (`shared::isr`) внутри `publish::run`; баннеры тоже без событий |
| social | ✅ — все события ниже (`modules/social/src/events.rs`) |
| realtime | ❌ — только потребитель |

## Все события (social)

| Событие | Каналы | `data` |
|---|---|---|
| `thread.created` | сущности темы | `thread_id`, `author_id` |
| `thread.updated` | тема, сущности (при смене набора — старые и новые) | `thread_id` |
| `thread.deleted` | тема, сущности | `thread_id` |
| `post.created` | тема, сущности темы | `thread_id`, `post_id`, `parent_id`, `author_id` |
| `post.updated`, `post.deleted` | тема | `thread_id`, `post_id` |
| `reply.created` | `user:` автора исходного сообщения (себе — нет) | `thread_id`, `post_id`, `parent_id`, `author_id` |
| `review.created` / `.updated` / `.deleted` | сущность | `review_id`, `entity_id`, `author_id` |
| `review.commented`, `review.comment_deleted` | сущность | `review_id`, `comment_id`, `entity_id`, `author_id` |
| `entity.reacted` | сущность | `entity_id`, `user_id` (что поставили — перечитать `GET /entities/{slug}/reactions`) |
| `interest.added`, `interest.removed` | `user:` | `entity_id` / `person_id` / `tag_id` / `room_id` (по realtime — также `award_id`, `award_edition_id`) |
| `chat.message.created` | комната (`entity:`, `person:`, `tag:`, `award:`, `room:`, `dm:`) | `kind`, `target_id`, `message` — **целиком** (`ChatMessage`) |
| `chat.message.updated`, `chat.message.deleted` | комната | `kind`, `target_id`, `message_id` → `GET /chat/messages/{id}` |
| `dm.created` | `user:` обоих участников | `dm_id` (realtime подписывает открытые соединения на `dm:<id>`) |
| `chat.room.created` | `rooms` | `room_id` |
| `chat.room.updated`, `chat.room.deleted` | `room:` и `rooms` | `room_id` |
| `chat.mention` | `user:` упомянутого | `kind`, `target_id`, `message` (целиком, для уведомления) |
| `chat.read` | `user:` | `kind`, `target_id`, `message_id` (другие устройства гасят счётчик) |

`thread.updated` — и правка автором, и закрытие/открытие admin; удаления — автором или admin. Коллекции и подписки на пользователей событий не публикуют.

## Расхождения и уточнения
- `.docs/backend/catalog.md` `<events>` пишет, что `search::update_index` обновляет **Meilisearch** — в коде это Tantivy (`modules/catalog/src/search.rs`, Meilisearch в коде отсутствует).
- CLAUDE.md перечисляет каналы `{Thread, Entity, Person, Tag, Room, User}`; в коде ещё `Award`, `AwardEdition`, `Dm`, `Rooms`.
- В таблице social.md `chat.message.created` указан для `entity:/person:/tag:/room:`; по realtime-доку и `Channel` событие идёт и в `award:` и `dm:`.
- CLAUDE.md называет исключением из «только id» только `chat.message.created`; на деле второе — `chat.mention`.
