---
tags: [nexus, backend, social, feed, collections]
module: social
source: .docs/backend/social.md, modules/social/src/{feed,collections,collection_links,collection_search,isr,slug}.rs
updated: 2026-12-05
---
# Social — лента и подборки

↩ [[Social — обзор]] · [[Social — API#Коллекции]] · [[Social — таблицы#Коллекции]]

## Лента
`GET /feed?type=review|thread|collection&limit=1..100 (20)&cursor=` — только вошедшим. Собирается при чтении из таблиц `social` **ярусами**:

```mermaid
flowchart LR
    A[1. Подписки<br/>рецензии, в т.ч. оценки без текста;<br/>темы; публичные коллекции] --> B[2. Интересы<br/>темы о сущностях из интересов<br/>и рецензии с текстом]
    B --> C[3. Популярное<br/>темы: больше сообщений,<br/>затем недавняя активность]
```
- Следующий ярус начинается, когда закончился предыдущий; записи первого яруса во втором не повторяются. Новичок видит только «популярное».
- Своих записей нет; записи заблокированных показываются как в других списках.
- Ответ `{items, next_cursor, limit}`; запись: `type`, `created_at`, одно из `review`/`thread`/`collection` и `reasons`: `{"type":"follow","user"}`, `{"type":"interest","entity"}`, `{"type":"popular"}`. Совпадение — одна запись с обеими причинами.
- Пагинация — непрозрачный курсор (ярус + место), без `total`.
- Индексы: публичные коллекции (`user_id`, `created_at DESC`) и `forum_threads` (`posts_count DESC`, `last_post_at DESC`, `id DESC`).

## Подписки
`follows` — подписка на пользователей; питает первый ярус ленты и политику лички `following` ([[Social — чат#Личные переписки]]). Событий не публикуют.

## Коллекции
- **Пользовательские**: `POST /collections`, произведения разных типов, ≤500 пунктов, `note` ≤1000, приватность `is_public`.
- **Особые (редакции, «Топ‑10»)**: admin ставит `featured_position` (только публичным), slug и оформление (`wallpaper_*`, `cover_url`, `theme`, `effects`, `accent_color`, `header_mode`).
- **Slug**: `^[a-z0-9]+(-[a-z0-9]+)*$`, 3–100, не UUID, не служебное (`slug::RESERVED`: `featured`, `new`, `by-slug`, `admin`, `create`, `edit`, `search`, `all`). Без slug — транслит (`slug::from_title`: «Русский топ 2021» → `russkiy-top-2021`, занят → `-2`…). Бывшие — навсегда в `collection_slug_history`; занятость = текущий у другой или в истории чужой; 409 `conflict`.
- **Связанные** (`collection_links`): направленные, ≤12, только публичные, позиции 0..n; приоритет над будущим автоподбором.
- **Обсуждение** (`collection_comments`): ответы к корню, 5 в минуту, `comments_locked` — пишет только admin. Событий нет.
- **Реакции и лайки**: `collection_reactions` (🔥😢🤔😴) пока рядом с `collection_likes` (±1) — фронт переключится отдельным релизом, данные не переносятся.
- **Поиск**: `GET /collections?q=` — Tantivy (`collection_search.rs`: `fill`/`spawn_fill` при старте, `update` после записи; перестройка `POST /admin/collections/index/rebuild`). Админский поиск `GET /admin/collections` — PG `ILIKE` + GIN trgm.

### Статика подборок (ISR, 2026-11-28)
Особая коллекция — статическая страница фронтенда `/collections/{slug}` (на диске `collections/<2 символа>/<slug>.html.br`), список — `/collections` (`/collections/featured` → 301).
- После правки, затрагивающей особую, `isr.rs` сравнивает `featured_slug` до/после и шлёт `republish_collection`: страницы со старым и новым slug, `/similar`, `/collections`, `/`. Ошибка сигнала не мешает записи (в фоне).
- Сигналят: admin — `delete_collection`, `feature/unfeature_collection`, `update_collection`, `put/delete_collection_item`; владелец — `update`, `delete`, `put_item`, `delete_item`, `reorder`; связи — `collection_links::set/add/remove`.
- Обычные `/collections/{uuid}` — живые; лайки и комментарии перерисовку не шлют; `/collections/all` фронт перерисовывает раз в 15 мин.
- Аналогично `person_ratings::republish_person` перерисовывает `/people/{slug}` после оценки, реакции и лайка человека.

## Расхождения и уточнения
- Статус источника помечает «новое в ленте по подпискам в реальном времени» и «умное популярное» как 🕓 — это по-прежнему так (в `feed.rs` популярное — только темы по числу сообщений).
- Лента не включает коллекции/рецензии в ярусе «популярное» — только темы форума (уточнено, в источнике сказано «остальные темы»).
