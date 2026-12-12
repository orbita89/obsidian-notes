---
tags: [nexus, frontend, backend-tasks]
updated: 2026-12-05
---
# Frontend — задачи для бэкенда

Часть [[Frontend — обзор]]. Индекс `docs/backend-tasks/*.md`, `plans/*.md` и промтов в `docs/` репозитория nexus_web. Бэкенд из фронтенда не правится — задачи ставятся сюда и решаются в nexus_project ([[Backend — архитектура]], [[Catalog — API]], [[Social — API]]).

> [!info] Как определён статус
> Грепом маршрутов `#[utoipa::path(path = …)]` и полей в `/home/dev/nexus_project/modules/*/src` (2026-12-05). ✅ — реализовано, 🟡 — частично/не удалось подтвердить полностью, ❌ — не найдено, 📝 — план фронтенда, не задача бэкенду.

## docs/backend-tasks

| Файл | Суть | Статус |
|---|---|---|
| `awards.md` | раздел «Награды»: премии, церемонии, номинации | ✅ `/awards`, `/awards/{slug}/{year}`, `/admin/awards/*` (catalog) |
| `banners-v2.md` | HTML-контент, слайды, кнопки, показ на любых страницах | ✅ `slides`, `targets` в `catalog/src/banners.rs` |
| `banners-custom-html.md` | вид `custom` — готовый HTML «как есть»; «везде» = главные страницы разделов | ✅ `custom_html` в `banners.rs` |
| `collection-comments.md` | обсуждение под коллекцией | ✅ `/collections/{id}/comments` (social) |
| `collection-related.md` | ручные «Похожие подборки» | ✅ `/collections/{id}/related`, `/admin/collections/{id}/related` |
| `collection-saves-similar.md` | избранные подборки + автоподбор похожих | ❌ эндпоинтов сохранения и `/collections/{id}/similar` нет (фронт — эвристика, `featured-similar`) |
| `cover-size.md` | `cover_width/height` в выдаче | ✅ поля в `catalog/src/models.rs` |
| `entity-card-social.md` | реакции любым эмодзи, счётчик обсуждения | ✅ `emoji` в `social/src/reactions.rs`, `threads_count` |
| `entity-likes.md` | «Нравится» у произведения | ✅ `/entities/{slug}/like`, `/likes` |
| `entity-neighbors.md` | соседи работы в выдаче для листания | ✅ `/entities/{slug}/neighbors` |
| `entity-notes.md` | личная заметка о произведении | ✅ `/entities/{slug}/note`, `/users/me/notes` |
| `featured-collections.md` | обои, тема, описания особых коллекций | ✅ (в файле: «Сделано», nexus `2fba7bd`) |
| `featured-collections-header.md` | правка админом, режим шапки | ✅ (в файле: «сделано»; `header_mode` в social) |
| `featured-collections-page-style.md` | обои/тема на всю страницу, акцент | ✅ (в файле: «сделано») |
| `featured-collections-slug.md` | читаемый URL `/collections/{slug}` | ✅ `slug` в Collection, `/collections/by-slug/{slug}` |
| `journal.md` | `GET /users/{username}/journal` для вкладки «Журнал» | ❌ маршрута нет (есть только `journal_count` в профиле); фронт собирает журнал запасным путём (`journal.fallback.ts`) из reviews/ratings/marks/likes |
| `likes.md` | лайки подборкам и людям | ✅ (в файле: «сделано», `c145ca3`) |
| `painting-page.md` | фрагменты картины, разбор, музей | 🟡 `catalog/src/fragments.rs`, `museum` есть; полноту разбора не проверял |
| `search-country.md` | фильтр `country` в поиске | ✅ `country` в `catalog/src/search.rs` |
| `search-scopes.md` | мультивыбор типов и коллекции в поиске | ✅ (в файле: «сделано», `ca0aa8c`) |
| `search-studio-logo.md` | `logo_url` студии в подсказках | ✅ `logo_url` в `search.rs` |
| `series-seasons.md` | сезоны и серии | ✅ `/entities/{slug}/seasons`, `/seasons/{slug}/episodes` (серии — в metadata сезона) |
| `tags-by-kind.md` | теги по разделам, описания | ✅ `by_kind` в `catalog/src/tags.rs`, `/search/tags?kind=` |

## plans/

| Файл | Суть | Статус |
|---|---|---|
| `book-entity-about.md` | блок «О книге», порядок кнопок, «Ещё книги автора» | 📝 план фронтенда |
| `profile-redesign.md` | шапка профиля + вкладка «Журнал» | 📝 план фронтенда (вкладка есть, бэкенд-эндпоинт журнала — ❌, см. выше) |
| `people-backend-task.md` | популярность людей внутри роли для `/people` | 🟡 в `people_search.rs` есть разбивка `per_role`; полноту пунктов не проверял |
| `people-notes-backend-task.md` | личная заметка о человеке | ✅ `/people/{slug}/note` |
| `people-photos-backend-task.md` | галерея фото человека | ✅ `photos` в `catalog/src/models.rs`, `admin/people.rs` |

## Промты и вопросы в docs/

| Файл | Суть | Статус |
|---|---|---|
| `backend-questions.md` | живой список недостающего в API (dev-окружение, надёжность refresh, архив, титры TMDB, фильтры, теги) + «Решено» | 🟡 смешанный, сверять по пунктам |
| `backend-prompt.md` | промт: карточка v2 и долги API | 🟡 исторический, большая часть перенесена в «Решено» |
| `backend-prompt-awards.md` | промт для раздела «Награды» | ✅ реализовано (см. `awards.md`) |
| `backend-prompt-meilisearch.md` | всё для списков — в Meilisearch | ✅ сделано 2026-10-15, но **устарело**: Meilisearch удалён, поиск — Tantivy |
| `chat-backend-task.md` | чат: комнаты, DM, блокировки, вложения | ✅ всё выкачено, включая вложения (`social/src/attachments.rs`) |

## Фронтенду (новое, 2026-12-05)
- `docs/backend-tasks/sort-overrides.md` — админка «Сортировки» (места и исключения), «Выбор редакции» (`sort=editorial`), `/people`: вкладки по видам, веса известности и доли ролей. Бэкенд готов (8055be3, 75558ac, 4b05dab), фронт — **не сделан**. См. [[Catalog — API]].

## Расхождения и уточнения

- `chat-backend-task.md` держит вложения в «Открытых задачах» — реализованы.
- `plans/people-backend-task.md` требует «всё через Meilisearch (`GET /search/people`)» — Meilisearch удалён, `/search/people` отвечает Tantivy/catalog.
- `docs/banners.md` описывает v1 баннеров — см. [[Frontend — баннеры]].
- В `featured-collections.md` и `likes.md` статус «сделано» указан в самом файле; остальные статусы выведены из кода бэкенда.
