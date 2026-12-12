---
tags: [nexus, backend, social, events]
module: social
source: .docs/backend/social.md <events>, <deps>; modules/social/src/{events,directory,refs}.rs
updated: 2026-12-05
---
# Social — события и зависимости

↩ [[Social — обзор]] · [[Realtime]] · [[Backend — архитектура]]

## Зависимости (справочники `shared::directory`)
```mermaid
flowchart LR
    catalog -- EntityDirectory, PersonDirectory, TagDirectory,<br/>StudioDirectory, AwardDirectory, EntityRatings* --> social
    auth -- UserDirectory --> social
    social -- InterestDirectory, Chat, UserRatings, PersonLikes --> realtime
    social -- InterestDirectory, UserRatings, PersonLikes --> catalog
    social -- EventBus --> realtime
```
\* `EntityRatings` реализует `catalog`, а **пишет** в него `social`.

### Что `social` читает
| Трейт | `state.` | Реализует | Методы |
|---|---|---|---|
| `EntityDirectory` | `entities` | catalog | `by_slug`, `by_ids`, `by_slugs`, `overviews`, `kind_counts` |
| `UserDirectory` | `users` | auth | `by_username` (активные), `by_ids` (вкл. заблокированных), `by_usernames` (упоминания), `search` (с `exclude`), `is_verified`, `count` |
| `PersonDirectory` | `people` | catalog | `by_slug`, `by_ids` → `PersonRef {id, slug, full_name, photo_url}` |
| `TagDirectory` | `tags` | catalog | `by_slug`, `by_ids` → `TagRef {id, slug, name, kind}` |
| `StudioDirectory` | `studios` | catalog | `by_slug`, `by_ids` → `StudioRef {id, slug, name, logo_url}` |
| `AwardDirectory` | `awards` | catalog | `by_slug` (`oscar` / `oscar-2024`), `by_ids` → `AwardRoomRef {id, slug, title, year, logo_url}` |
| `EntityRatings` | `ratings` | catalog | `set`, `replace_all` — сводки оценок для сортировок `popular`/`rating` (после записи рецензии и при старте) |

`EntityRef` = `id, kind, slug, title, cover_url, release_date`; `UserRef` = `id, username, display_name, avatar_url` — так же они выглядят в API.

### Что `social` реализует
| Трейт | `state.` | Кто читает | Методы |
|---|---|---|---|
| `InterestDirectory` (`PgInterestDirectory`) | `interests` | realtime, catalog | `entity_ids`, `person_ids`, `tag_ids`, `room_ids` (системные — всем), `entities_in_use` (UNION по `user_interests`, `reviews`, `collection_items`, `entity_marks`, `entity_reactions`, `forum_thread_entities` — не архивировать), `people_in_use` |
| `Chat` (`PgChat`) | `chat` | realtime | `send`, `read`, `room_by_slug`, `room_slugs`, `flush`, `dm_member`, `dm_room_ids` |
| `UserRatings` (`PgUserRatings`) | `user_ratings` | catalog | `mine(user, entity_ids)` — свои оценки (таблетки сезонов) |
| `PersonLikes` (`PgPersonLikes`) | — | catalog | счётчики лайков, `ratings`, `reactions` людей для статической карточки |

> [!note] Правила
> Модуль зависит только от `libs/shared`; без N+1 (`refs.rs`: свои строки → id → один `by_ids`); сортировать по названию сущности или имени автора `social` не может. В тестах — `state.entities = Arc::new(Fake)` (тест `social_reads_entities_through_directory`). Подключение: `nexus::directories(pool)` в `app`, `test_utils::directories` в тестах.

## События (`events.rs`)
Публикуются после `commit`, в `data` — только id (кроме отмеченных).

| Событие | Каналы | `data` |
|---|---|---|
| `thread.created` | сущности темы | `thread_id`, `author_id` |
| `thread.updated` | тема, сущности (старые и новые) | `thread_id` — правка автором и lock/unlock |
| `thread.deleted` | тема, сущности | `thread_id` |
| `post.created` | тема, сущности | `thread_id`, `post_id`, `parent_id`, `author_id` |
| `post.updated`, `post.deleted` | тема | `thread_id`, `post_id` |
| `reply.created` | автор родительского (не себе) | как `post.created` |
| `review.created/updated/deleted` | сущность | `review_id`, `entity_id`, `author_id` |
| `review.commented`, `review.comment_deleted` | сущность | + `comment_id` |
| `entity.reacted` | сущность | `entity_id`, `user_id` |
| `interest.added`, `interest.removed` | пользователь | `entity_id` / `person_id` / `tag_id` / `room_id` |
| `chat.message.created` ⚠️ | комната | `kind`, `target_id`, `message` — **целиком**; публикуется **до** записи в PG |
| `chat.message.updated/deleted` | комната | `kind`, `target_id`, `message_id` |
| `chat.mention` ⚠️ | `user:` | `kind`, `target_id`, `message` — целиком |
| `chat.read` | пользователь | `kind`, `target_id`, `message_id` — публикуется сразу |
| `dm.created` | `user:` обоих | `dm_id` |
| `chat.room.created` | `rooms` | `room_id` |
| `chat.room.updated/deleted` | `room:` и `rooms` | `room_id` |

Не публикуют: коллекции, подписки, лайки, заметки, отметки, реакции людей, пометки в читалке.

## Расхождения и уточнения
- Таблица трейтов в `<deps>` источника не включает `PersonDirectory`/`TagDirectory`/`StudioDirectory`/`AwardDirectory`/`UserRatings` в саму таблицу (они описаны абзацами ниже), а строка «Подключение» перечисляет `Directories { entities, users, interests, ratings, chat, people, tags }` — без `studios`, `awards`, `user_ratings`; вероятно устарела.
- Список каналов в CLAUDE.md (`Thread, Entity, Person, Tag, Room, User`) неполон: в `shared::events::Channel` есть ещё `Award`, `AwardEdition`, `Dm`, `Rooms` (проверено по `libs/shared/src/events.rs`).
- `chat.mention` — второе исключение из правила «только id», в CLAUDE.md не упомянуто.
