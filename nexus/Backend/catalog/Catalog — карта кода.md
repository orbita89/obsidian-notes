---
tags: [nexus, backend, catalog, code]
updated: 2026-12-05
source: .docs/backend/catalog.md <code_map>, ls modules/catalog/src, app/tests
---

# Catalog — карта кода

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]]

Крейт `modules/catalog/` (зависит только от `libs/shared`). Роутер — `lib.rs::router() -> OpenApiRouter<AppState>`, монтируется под `/api/v1/catalog` в `app/src/lib.rs`. Эндпоинты — [[Catalog — API]].

## Корень `src/`
| Файл | Что внутри |
|---|---|
| `lib.rs` | Объявление модулей, роутер |
| `models.rs` | `EntityKind`, DTO, `VISIBLE`, `IN_CATALOG`, `ENTITY_COLUMNS_LEAN`; `Page<T>` из `shared::pagination` |
| `metadata.rs` | Схемы `metadata` по типам и проверка (книги — `LibgenSource`, `LibgenFile`; серии — `metadata::episodes`) |
| `validate.rs` | slug, строки, URL, роли, размеры обложки; UNIQUE → 409 |
| `entities.rs`, `people.rs`, `tags.rs` | Публичное чтение (`tags.rs` — `TAG_COUNT_COLUMNS`, `by_kind`) |
| `seasons.rs` | Сезоны и серии, рейтинги сезонов (`UserRatings`) |
| `fragments.rs` | Фрагменты картин, `of_entities` пачкой |
| `studios.rs` | `sync`, `refs`, `GET /studios/{slug}`, `metadata_filter` |
| `awards.rs` | Раздел «Награды», `entity_awards`/`person_awards`, `facets_of` |
| `banners.rs` | Баннеры: модель, `Draft::validate`, `sanitize_html`, `sanitize_custom_html`, сопоставление путей |
| `directory.rs` | Реализации справочников: `PgEntityDirectory`, `PgPersonDirectory`, `PgTagDirectory`, `PgStudioDirectory`, `PgEntityRatings`, `PgAwardDirectory` |
| `search.rs` | API поиска: `GET /search`, подсказки, `neighbors`, `explain`, `index_entities`, `reindex` (обёртка над `index`) |
| `people_search.rs` | `GET /search/people`, `refresh_fame` → `person_stats`, `update_index` |
| `publish.rs` | `publish::run`: `Touched` (+`collect_awards`), шаги search → isr |
| `jobs.rs` | `JobEvent`, `Reporter`, ответ `text/event-stream` |
| `ranking.rs` | Балл «Рекомендуемые» (фильмы), предпросмотр, пересчёт |
| `rank_kinds.rs` | Баллы по видам (`catalog_rank_kinds`) |
| `tmdb.rs` | «Обновить рейтинги», «Пересобрать активные» |
| `ai.rs` | Провайдеры ИИ админки (`catalog_ai_providers`), CLI `nexus ai list\|add\|set\|test\|rm` |
| `scripts.rs` | Реестр скриптов админки `SCRIPTS` (`books-llm`) |

## Подкаталоги
| Каталог | Что |
|---|---|
| `index/` | **Единый индекс `catalog`**: `mod.rs` (`CatalogIndex`, кэш, прогрев), `schema.rs` (`catalog-5`), `query.rs`, `collect.rs` (`OrdHits`, `OrdSet`), `types.rs`, `sidecar.rs` (`EntitySidecar`), `people_sidecar.rs`, `columns.rs`, `refs.rs`, `weights.rs` (`search_popularity`), `sync.rs` (rebuild/update/refresh_hidden), `search.rs` |
| `archive/` | `mod.rs` (эндпоинты архива), `index.rs` (Tantivy архива), `pipeline.rs` (`dump`, `build`), `enrich.rs` (TMDB: `fetch_movie`, `insert_film`, `slugify`) |
| `books/` | `mod.rs` (`nexus books import`), `dump.rs`, `cassandra.rs`, `genres.rs`, `reader.rs` (EPUB), `ranks.rs`, `index.rs`/`search.rs`/`sync.rs`/`sidecar.rs`/`archive.rs` (книжные части поиска и архива) |
| `tutor/` | ИИ-обсуждения: `threads.rs` (ручки `/…/tutor`, `/me/tutor`, `/tutor/{id}`), `providers.rs` (`/me/ai-providers`), `llm.rs`, `prompt.rs`, `templates.rs` (`PERSON_BUILTINS`) |
| `admin/` | Админка: `entities`, `episodes`, `fragments`, `relations`, `people`, `tags`, `awards`, `banners`, `books`, `covers`, `indexes`, `sidecar`, `static_pages`, `ai`, `prompts`, `scripts` |
| `media/` | `nexus media`: `providers.rs`, `pick.rs` (фильтр Rutube) |
| `works/`, `people_idx/` | ⚠️ Старые индексы до 2026-11-25 — **не подключены** в `lib.rs`, не компилируются |

## CLI (`app/src/main.rs`)
`nexus archive dump|build|ids`, `nexus books import|cassandra|ranks|index|sidecar|load`, `nexus search rebuild|merge|query|explain|bench|memory`, `nexus media`, `nexus ai …`.

## Тесты
| Файл | Покрывает |
|---|---|
| `app/tests/catalog.rs` | основное чтение и админка (фикстуры `app/tests/fixtures/catalog.sql`) |
| `app/tests/catalog_index.rs`, `works_tantivy.rs`, `people_tantivy.rs` | поиск (`test_utils::with_index` — временный `SEARCH_INDEX_DIR`) |
| `app/tests/seasons.rs`, `paintings.rs`, `studios.rs`, `awards.rs` | разделы |
| `app/tests/archive.rs` | архив (свой каталог индекса на тест) |
| `app/tests/books.rs`, `books_cassandra.rs` | импорт книг |
| `app/tests/ai_providers.rs`, `ai_tutor.rs`, `admin_scripts.rs`, `media.rs` | ИИ, скрипты, медиа |

Запуск — только затронутых: `make test-one T=<suite>`. Живые проверки — `http/catalog.http`.

## Расхождения и уточнения
- Карта кода исходника упоминает `engine.rs` («маршрутизатор Meilisearch ↔ Tantivy по `SEARCH_TANTIVY`») — файла нет.
- Исходник: «Тесты поиска ходят в настоящий Meilisearch из `make up`» — устарело, тесты используют временный каталог Tantivy.
- Не было в исходной карте: `tutor/`, `rank_kinds.rs`, `index/weights.rs`, `index/refs.rs`, `index/columns.rs`, `admin/{sidecar,prompts,covers}.rs`.
