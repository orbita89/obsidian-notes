---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/catalog_index.rs
---
# Тесты — catalog_index

Единый индекс каталога `catalog::index` (`SEARCH_INDEX_DIR/catalog`: книги, работы, люди в одном индексе): выдача, фильтры, соседи, подсказки, перестройка целиком и по виду, защита размера, ручные операции админки, режим только-чтения.
Запуск: `make test-one T=catalog_index`. **8 тестов.** Фикстуры `fixtures/catalog.sql` (+ SQL-вставки картин/игр/статистики); индекс во временном каталоге (`Dir`); построение — `catalog::index::sync::rebuild(Target::All|People|Kinds)`. Сюда перенесены `works_tantivy.rs` и `people_tantivy.rs`.

## Покрытие по эндпоинтам/темам

### Выдача и подсказки
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `works_search_sorts_neighbors_and_similar` | После rebuild ≥3 документа; `kind=movie&q=дюна` без книг; `kind=game`; `sort=top_rated` (`total=2`), `sort=recommended&q=`; соседи `dune-2021` в `recommended`; `/search/studios` отдаёт массив. Несмотря на имя, `similar` не проверяется | [[Catalog — API#Поиск (Tantivy)\|GET /search, /search/studios]], [[Catalog — API#Сущности\|GET /entities/{slug}/neighbors]] |
| `painting_and_game_search_with_facets` | Фильтр `museum`, подсказки музеев (2), издателей игр по `q`, поиск игры по названию | [[Catalog — API#Поиск (Tantivy)\|GET /search, /search/museums, /search/publishers]] |
| `people_search_is_answered_by_the_catalog_index` | `Target::People`: 4 документа `person` («nobody» без работ не попадает); слой Б собран тем же проходом; тёзки по известности, `original_name`, нет поля `fame`; латиница с опечаткой; чередование ролей, `facets.known_for`, пагинация; `total` = счётчик роли | [[Catalog — API#Поиск (Tantivy)\|GET /search/people]] |
| `search_without_index_dir_is_503` | Без `SEARCH_INDEX_DIR` — 503 | [[Catalog — API#Поиск (Tantivy)\|GET /search]] |

### Перестройка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `rebuild_is_one_commit_and_the_size_guard_keeps_the_old_index` | Два rebuild подряд — один каталог `catalog/` без поколений `.v*`; после `DELETE FROM entities` rebuild — ошибка (порог 80%), поиск отдаёт старое | функция; [[Catalog — поиск (Tantivy)#Синхронизация и перестройка]] |
| `one_kind_can_be_rebuilt_alone` | `Target::Kinds([Game])` не трогает документы `movie` и `person` | функция; аналог [[Catalog — API#Поиск и индексы\|POST /admin/search/indexes/{id}/rebuild]] |

### Админка индексов
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `ratings_sync_is_a_manual_admin_operation` | 401 / 403 (`user`) / 202 (admin); ход в `operation` (`op=ratings`, `finished_at`, `ok=true`) через опрос до 30 с | [[Catalog — API#Поиск и индексы\|POST /admin/search/indexes/catalog/ratings, GET /admin/search/indexes]] (⚠ `…/catalog/ratings` в таблице доки нет) |
| `readonly_index_refuses_every_rebuild` | `SEARCH_INDEX_READONLY`: 8 POST-ручек (rebuild catalog/people, sidecar, ratings, merge catalog/collections, `/admin/books/sidecar`, `social /admin/collections/index/rebuild`) — 409 `index_readonly`; список индексов `readonly: true`; CLI-функции (`sync_ratings`, `reload_sidecar`, `rebuild`, `collection_search::rebuild`) — ошибка; точечный `collection_search::update` — молча пропускается | [[Catalog — API#Поиск и индексы\|/admin/search/indexes/*, /admin/books/sidecar]], [[Catalog — поиск (Tantivy)#Прод: только чтение]]; social-ручка — [[Social — API]] |

## Тестовые данные
- Фикстура `catalog.sql` через `test_utils::db(&MIGRATOR, &["catalog"])` + доп. `INSERT` в тестах: картины/игры с `metadata` (`painting_and_game_search_with_facets`), `entity_stats (tmdb_votes, rank_score)`, человек `denis-extra` «Дени Статист» с титром (`people_search_is_answered_by_the_catalog_index`).
- Состояние: `state(pool)` — `SEARCH_INDEX_DIR` = `temp_dir/nexus-works-<uuid>`, удаляется в `Dir::drop`; `search_reindex_min_percent = 80` в тесте защиты размера; `search_index_readonly = true` в readonly-тесте.
- Построение: `catalog::index::sync::rebuild(&state, Target::All | Kind, &Reporter::silent(), force)`.
- Токены: `token(state, role)` → `{role}@example.com`.
- Фейков/моков внешних сервисов нет.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| `search_without_index_dir_is_503` | без `SEARCH_INDEX_DIR` | 503 |
| `rebuild_is_one_commit_and_the_size_guard_keeps_the_old_index` | удаление >20 % сущностей, min 80 % | старый индекс остаётся, ошибка guard |
| `people_search_is_answered_by_the_catalog_index` | `/search/people?limit=3`, `offset=3` | 3 элемента, фасеты `{"actor":2,"author":1,"director":1}` |
| `ratings_sync_is_a_manual_admin_operation` | POST без токена / user / admin | 401 / 403 / 202, `operation.op=ratings, ok=true` |
| `readonly_index_refuses_every_rebuild` | 8 POST-ручек | 409 `code=index_readonly`, `readonly: true` в списке |

## Что ещё покрыть
**P1**
- `rebuild_http_202_then_409_while_running` — `POST /admin/search/indexes/catalog/rebuild` дважды подряд.
- `search_during_rebuild_serves_old_index` — параллельно `GET /search` во время rebuild: 200, не 5xx, старые результаты.
- `index_admin_endpoints_forbid_user` — 401/403 для `GET /admin/search/indexes`, `merge`, `sidecar`, `/admin/search/sidecar|layout|explain`.

**P2**
- `rebuild_unknown_index_id_404` — `/admin/search/indexes/nope/rebuild`.
- `merge_reduces_segments` — `POST /admin/search/indexes/{id}/merge` 202 + `operation.op=merge`.
- `sidecar_item_and_layout` — `/admin/search/sidecar/item`, `/layout` форматы.
- `similar_from_index` — добавить проверку `/similar` (имя теста обещает).
- `studios_suggest_content` — `/search/studios?q=` возвращает нужные элементы, не только массив.
- `search_pagination_edges` — `limit=0`, `limit=101`, `offset` > total.
- `search_unicode_query` — «ё/е», эмодзи, `q` из пробелов → 400/пустая выдача, не 500.
- `rebuild_force_skips_size_guard` — `force=true` переключает на маленький индекс.

**P3**
- `explain_shows_score_parts` — `/admin/search/explain`.
- Убрать дубли с `catalog.rs` (см. «Оценка»).

### Нагрузочные сценарии (сервер 2 ГБ / 2 ядра)
| Эндпоинт | Профиль | Метрика |
|---|---|---|
| `GET /search?q=` случайные слова + фасеты | k6 ramp 0→40 VU, 5 мин | p95 < 150 мс, RSS процесса < 700 МБ |
| `GET /search/people`, `/search/museums`, `/search/publishers` | oha `-c 20 -z 1m` каждый | p95 < 100 мс |
| rebuild под чтением 20 VU | 1 rebuild за прогон | 0 ошибок, p95 чтения < 2× базового, пик RAM < 1,5 ГБ |

## Оценка
- **Нужен ли:** ценные — `rebuild_is_one_commit…`, `one_kind_can_be_rebuilt_alone`, `readonly_index_refuses_every_rebuild` (защита прода), `ratings_sync…`, `painting_and_game_search_with_facets`.
- **Дубли с `catalog.rs`:** `people_search_is_answered_by_the_catalog_index` ≈ `catalog::people_search_ranks_by_fame`; `search_without_index_dir_is_503` ≈ `catalog::search_returns_503_when_index_dir_is_not_set`; размерная защита частично ≈ `catalog::reindex_refuses_to_switch_to_much_smaller_index`. Лучше держать индексные проверки здесь, а в `catalog.rs` убрать повторы.
- **Слабые:** `works_search_sorts_neighbors_and_similar` — имя обещает `similar`, а его нет; `/search/studios` проверен только «это массив». Переименовать/дописать.
- `readonly_index_refuses_every_rebuild` проверяет и `social` (кросс-модульный тест в сюите catalog) — нормально как интеграционный, но при изменениях в social падает здесь.
- **Дыры:**
  - HTTP `POST /admin/search/indexes/{id}/rebuild` в обычном режиме (202, 409 «уже идёт», `?force`, неизвестный `id` → 400/404) — не проверен; есть только readonly-409.
  - `/admin/search/indexes/{id}/merge`, `/catalog/sidecar` в обычном режиме, `/admin/search/sidecar`, `/sidecar/item`, `/layout`, `/explain` — нет тестов.
  - 403 для readonly-ручек не проверено (только admin); 401/403 у `/admin/search/indexes` GET.
  - `GET /search/countries` (есть в доке) — ⚠ роут в коде не найден; тестов нет.
  - `/admin/books/index*` (rebuild/merge/cache) — проверить в `books.rs`.
- **Нагрузочные кандидаты:** `GET /search` с `q` и фасетами, `/search/people`, `/search/museums`, `/search/publishers` — те же горячие пути, что в [[Тесты — catalog]]; отдельный сценарий «rebuild под чтением» (поиск во время перестройки должен отвечать старым индексом).
