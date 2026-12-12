---
tags: [nexus, backend, social, code]
module: social
source: .docs/backend/social.md <code_map>, ls modules/social/src
updated: 2026-12-05
---
# Social — карта кода

↩ [[Social — обзор]] · [[Social — API]] · [[Backend — архитектура]]

Каталог `modules/social/src/`. Роутер — `lib.rs` (`pub fn router() -> OpenApiRouter<AppState>`, монтируется в `app/src/lib.rs` под `/api/v1/social`).

| Группа | Файл | Что внутри |
|---|---|---|
| Каркас | `lib.rs` | Роутер (`utoipa_axum::routes!`) |
| | `models.rs` | DTO и строки БД |
| | `refs.rs` | Сущности и пользователи через справочники, пакетно |
| | `validate.rs` | Строки, оценка, `emoji`, `MAX_ENTITY_EMOJI`; FK violation → 404 |
| | `events.rs` | События для [[Realtime]] |
| | `directory.rs` | `PgInterestDirectory`, `PgPersonLikes`, `PgUserRatings` |
| | `isr.rs` | Сигналы перерисовки статики фронтенда |
| Рецензии | `reviews.rs`, `votes.rs`, `comments.rs`, `ratings.rs` | Рецензии, голоса, комментарии к рецензиям, сводки `EntityRatings` |
| Реакции/лайки | `reactions.rs`, `likes.rs`, `person_ratings.rs`, `person_reactions.rs` | Эмодзи произведений и коллекций; лайки профилей/подборок/людей/произведений, «Что нравится»; оценки и реакции людей |
| Комментарии | `target_comments.rs`, `user_comments.rs` | Комментарии к entity/person/studio; «Мои комментарии» (`UNION ALL`) |
| Профиль | `profiles.rs`, `stats.rs`, `follows.rs`, `reputation.rs` | Шапка и поиск пользователей; аналитика (`visible`); подписки; карма (суточная задача, advisory lock) |
| Коллекции | `collections.rs`, `collection_links.rs`, `collection_comments.rs`, `collection_search.rs`, `slug.rs` | CRUD и пункты; связанные; обсуждение; индекс Tantivy; slug особых |
| Форум | `threads.rs`, `posts.rs` | Темы и сообщения |
| Интересы | `interests.rs` | `add_interest` / `remove_interest` для сущностей, людей, тегов |
| Чат | `chat.rs`, `chat_batcher.rs`, `rooms.rs`, `dm.rs`, `attachments.rs` | `PgChat`, история, поиск, упоминания; пакетная запись; комнаты и жалобы; личка и блокировки; вложения WebP |
| Лента | `feed.rs` | Ярусы, курсор |
| Личное | `marks.rs`, `notes.rs`, `annotations.rs`, `me_state.rs` | Отметки; заметки о работах и людях; закладки/выделения читалки; снимок `/users/me/state` |
| Модерация | `admin.rs` | Удаление, особые коллекции (`collections::Editor::Admin`), поиск коллекций |

## Связанное вне модуля
- `app/src/lib.rs` — монтирование, middleware `flush_chat_before_social`.
- `app/src/main.rs` — SIGTERM: закрыть WS (1012) и `state.chat.flush()` (таймаут 10 с).
- `libs/shared/src/directory.rs`, `libs/shared/src/events.rs` — трейты и каналы.

## Тесты и проверки
- `app/tests/social.rs`, `app/tests/chat.rs` (WebSocket + REST), `app/tests/forum.rs`, `app/tests/interests.rs`, `app/tests/feed.rs`; фикстуры `app/tests/fixtures/catalog.sql`, пользователи — dev login.
- Живые проверки: `http/social.http`, `http/forum.http` (всё созданное сами удаляют; `forum.http` сначала чистит темы «Проверка из http/forum.http…»).
- Запуск: `make test-one T=social` и т. п., `cargo test -p social --lib`; контракт — `make openapi`.

## Расхождения и уточнения
- `<code_map>` источника **не содержит** `annotations.rs`, `me_state.rs`, `profiles.rs`, `follows.rs` (последние лишь в общей строке), `person_reactions.rs` — добавлены по `ls modules/social/src`.
