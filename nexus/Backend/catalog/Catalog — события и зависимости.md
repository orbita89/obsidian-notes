---
tags: [nexus, backend, catalog, events, deps]
updated: 2026-12-05
source: .docs/backend/catalog.md (<deps>, <events>), modules/catalog/src/directory.rs, libs/shared/src/state.rs
---

# Catalog — события и зависимости

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · См. [[Catalog — карта кода]]

## События (EventBus)
> [!note] `catalog` событий не публикует
> В коде модуля нет ни одного вызова `state.events.publish`. Об изменениях он сообщает напрямую внутри `publish::run` после коммита: в поисковый индекс Tantivy и ISR-вебхук фронтенда (`shared::isr`). Баннеры — тоже без событий: фронтенд читает `GET /banners?path=` (кэш `max-age=60`).

## Справочники, которые реализует catalog
Другие модули читают данные каталога **только** через трейты `shared::directory`, без JOIN (`modules/catalog/src/directory.rs`). Всегда пачками.

| Трейт | Реализация | Поле `AppState` | Методы | Кто использует |
|---|---|---|---|---|
| `EntityDirectory` | `PgEntityDirectory` | `entities` | `by_slug`, `by_slugs` (только видимые: скрытая → 404), `by_ids` (все), `overviews` → `EntityRef` | social, realtime |
| `EntityRatings` | `PgEntityRatings` | `ratings` | `set`, `replace_all` — **пишет** `social` в `entity_ratings` | social |
| `PersonDirectory` | `PgPersonDirectory` | `people` | `by_slug` (только публичные), `by_ids` → `PersonRef {id, slug, full_name, photo_url}` | social, realtime |
| `TagDirectory` | `PgTagDirectory` | `tags` | `by_slug`, `by_ids` → `TagRef {id, slug, name, kind}` | social, realtime |
| `AwardDirectory` | `PgAwardDirectory` | `awards` | `by_slug` (`oscar` — премия, `oscar-2024` — церемония), `by_ids` → `AwardRoomRef` | комнаты чата, каналы `award:<slug>` |
| `StudioDirectory` | `PgStudioDirectory` | `studios` | `by_slug`, `by_ids` → `StudioRef {id, slug, name, logo_url}` | комментарии к страницам студий (social) |

## Справочники, которые catalog потребляет (реализует `social`)
| Трейт | Поле | Зачем |
|---|---|---|
| `PersonLikes` (`PgPersonLikes`) | `person_likes` | `counts`, `mine`, `ratings`, `reactions` для `PersonDetail` |
| `UserRatings` (`PgUserRatings`) | `user_ratings` | `mine(user, entity_ids)` — свои оценки на таблетках сезонов |
| `InterestDirectory::entities_in_use` | `interests` | какие сущности сборка архива не удаляет |
| `InterestDirectory::people_in_use` | `interests` | каких людей не удалять при переносе в архив |

```mermaid
flowchart LR
  subgraph catalog
    D[directory.rs]
  end
  social -- EntityRatings.set --> D
  social -- Entity/Person/Tag/Studio/AwardDirectory --> D
  realtime -- Person/Tag/AwardDirectory --> D
  D -. PersonLikes / UserRatings / InterestDirectory .-> social
```

## Внешние интеграции и крейты
| Что | Где | Назначение |
|---|---|---|
| Поиск | `tantivy` 0.26 (`mmap`, `lz4`, `zstd`, `stemmer`), `tantivy-fst`, `roaring`, `arc-swap`, `bytemuck` | индекс `catalog`, архив; `SEARCH_INDEX_DIR`, `ARCHIVE_DIR`, `SEARCH_INDEX_READONLY`, `SEARCH_REINDEX_MIN_PERCENT` |
| Блокировки перестройки | `shared::cache::LocalStore` (память процесса) | Redis убран 2026-11-26 |
| ISR фронтенда | `shared::isr` — `POST {ISR_URL}/_isr/revalidate`, `GET /_isr/status` | пересборка статики |
| TMDB API | `reqwest`; `TMDB_API_KEY` (v3 параметром / v4 Bearer), `TMDB_API_URL`, `ARCHIVE_RESTORE_PER_HOUR` (`governor`) | возврат из архива, студии |
| Дампы TMDB/IMDb | `reqwest` + `flate2`; `TMDB_EXPORTS_URL`, `IMDB_DATASETS_URL` | «Обновить рейтинги» |
| LibGen | локальный дамп, обложки `https://libgen.is/covers/` | `nexus books import` |
| Читалка | `libarx` 0.4.2; `BOOKS_ARCHIVES_DIR`, `BOOKS_EPUB_CACHE_DIR`, `BOOKS_EPUB_CACHE_MB` | EPUB |
| Обложки книг | `BOOK_COVERS_DIR` | загрузка AVIF |
| ИИ | `reqwest` (Anthropic Messages / OpenAI Chat Completions), `pgcrypto`, `AI_SECRET_KEY` | провайдеры, тьютор, скрипты |
| Скрипты | `SCRIPTS_PYTHON` | `/admin/scripts` |
| HTML баннеров | `ammonia` 4 (MPL-2.0 транзитивно — исключение в `deny.toml`) | санитизация |
| Ошибки с полем | `AppError::Invalid { field, message }` | 400 `{error, code: "validation", field}` |

## Расхождения и уточнения
- В исходнике строка «Поиск — `shared::search` (HTTP API Meilisearch через reqwest)» устарела: модуля `shared::search` нет (в `libs/shared/src` — `tantivy.rs`, `cache.rs`, `isr.rs`…), поля `search` в `AppState` нет.
- «Книжный поиск… `BOOKS_INDEX_DIR`; не задан — книги в Meilisearch» — устарело, книги в `catalog`.
- Раздел `<events>` исходника говорит «`search::update_index` (Meilisearch)» — на деле обновление Tantivy через `index::sync::update`.
- CLAUDE.md перечисляет справочники без `StudioDirectory`, `PersonLikes`, `UserRatings` — они есть в `AppState`.
