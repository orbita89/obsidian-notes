---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/archive.rs
---
# Тесты — archive

Холодный архив каталога (Tantivy): сборка горячего слоя и архива из дампа (`catalog::archive::pipeline`), поиск/страница/статистика архива, промоушен и демоушен в админке, возврат фильма при открытии страницы (подставной TMDB). Запуск: `make test-one T=archive`. **6 тестов** (`#[tokio::test]`), без SQL-фикстур: каталог заводится в `Ctx::seed` (7 фильмов, люди, тег `drama`, интерес пользователя), временный `ARCHIVE_DIR`, `tmdb_api_key = None`, локальный фейковый TMDB (`fake_tmdb`, `/movie/{id}`: 3 — полный фильм, 9 — 500, иначе 404). Логика — [[Catalog — архив и публикация#Холодный архив]].

## Покрытие по эндпоинтам/темам

### Сборка архива (CLI, без HTTP)
| Тест | Что проверяет | Эндпоинт / доку |
|---|---|---|
| `build_splits_hot_layer_and_archive` | `pipeline::dump` (6 строк из БД, ручной фильм не в дампе) + `build` (ru=2, foreign=1): точный `BuildReport` (8 строк, 1 невалидная, 3 горячих, 1 вставлен, 1 включён, 4 в архив, 3 удалено, 1 оставлен из-за интересов пользователя, 1 человек без работ удалён). В БД остаются нужные slug; у вставленного `ru-new` — `active`, tmdb id, popularity, `original_title` с кавычками. Счётчики `person_credit_counts` и `tags.entities_count` пересчитаны. Повторный дамп переносит обложку архива; повторная сборка ничего не меняет (идемпотентность). | [[Catalog — архив и публикация#Конвейер (CLI)]] |
| `deferred_delete_and_purge_script` | Сборка с `defer_delete` ничего не удаляет (`deferred=3`), затем `scripts/archive-purge.sql` даёт ту же БД, людей и счётчики; повторный purge — no-op. | [[Catalog — архив и публикация#Конвейер (CLI)]] |

### Публичное чтение архива
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `build_splits_hot_layer_and_archive` | `/archive/stats` до/после (`total`, `by_kind` по всем видам, `?kind=movie/book`); `/archive/search`: поиск по title и orig_title, точная форма документа, `total/limit=20/offset`, пагинация без пересечений; фильм «в интересах» не в архиве; `/archive/entities/{slug}` — 200 с обложкой, 404 для горячего и невалидного slug. | [[Catalog — API#Холодный архив\|GET /archive/search, /archive/stats, /archive/entities/{slug}]] |
| `archive_search_validates_query` | 400: пустой `q`, `limit` 0/21, `offset` -1/1001, `q` > 200, `stats?kind=film`; синтаксис Tantivy (`title:"(`) не ломает поиск; без `ARCHIVE_DIR` все три ручки → 503. | [[Catalog — API#Холодный архив\|GET /archive/*]] |

### Админка: промоушен / демоушен
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `promote_moves_film_from_archive_to_catalog` | 401 гость, 403 user, 404 нет/невалидный slug; занятый писатель архива → 409 без записи в БД; 201 с полями карточки (title, original, дата, обложка); карточка видна в `/entities/{slug}`, `active_manual = true`, документ убран из архива и поиска; повтор → 404. | [[Catalog — API#Архив\|POST /admin/archive/promote/{slug}]] |
| `demote_moves_films_to_archive_and_build_keeps_them_cold` | 401/403; 400: пустой список, >100, дубли, невалидный slug; 409 при занятом писателе без изменений; 200 `{archived, skipped[{reason: in_use / not_found}]}`; удаление из БД вместе с людьми без работ; ручная пометка в архиве; обложка/popularity переносятся; карточка → 404; следующая сборка не возвращает ручные (`manual_archived=2`); промоушен снимает пометку. | [[Catalog — API#Архив\|POST /admin/archive/demote]] |

### Возврат при открытии страницы
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `restore_on_open_brings_the_full_film_back` | Без ключа TMDB → 503 `restore_unavailable`; 201 полная карточка из TMDB (описание, постер w780, runtime, студии, теги-жанры `drama/sci-fi`, люди с позициями по ролям); запрос к TMDB с `language=ru-RU`, `api_key`, `append_to_response=credits`; `entity_stats` (imdb, popularity, votes), `external_ids.tmdb`; убран из архива. Повтор — 200 без нового запроса к TMDB. TMDB 500 → 503 `tmdb_unavailable`, фильм остаётся в архиве. TMDB 404 → 201 «скелет». Лимит в час → 429. 404 для нет/невалидного slug. Демоутнутый вручную → 409 `kept_in_archive`. | [[Catalog — API#Холодный архив\|POST /archive/entities/{slug}/restore]], [[Catalog — архив и публикация#Возврат из архива открытием страницы]] |

## Тестовые данные

- Фикстур нет: `Ctx::seed()` пишет 7 фильмов прямо в `entities`+`entity_stats`: `ru-hit-1` (tmdb 1, pop 50, active), `ru-hit-2` (2, 40), `ru-low` (3, 1.0, inactive), `en-hit` (4, 30), `en-low` (5, 2.0, active), `en-used` (6, 0.5, в `user_interests` у `fan@example.com`), `manual-low` (7, 0.1, `active_manual`). Люди `only-en-low`, `both`, тег `drama`, `cover_url = https://img.test/<slug>.jpg` у `en-low`/`ru-low`.
- Временный каталог (`TempDir` с `Drop`) под Tantivy-архив и дамп (`dump_path`); `pipeline::dump` + строки «извне» → `BuildReport` (`from_db = 6`, manual-low не в дампе). Фейковый TMDB (`fake_tmdb()`, axum на случайном порту, журнал запросов) для «возврата при открытии».
- Проверки: `archived_tmdb() == [2,3,5,9]`, счётчики `(1,1,1)`, повторная сборка идемпотентна `(0,0,0)`, поиск по кириллице (`хит`) и латинице (`small%20film`), пагинация архива (2 + 1, без пересечений), 404 для отсутствующих slug, `GET /archive/stats`.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| build_splits_hot_layer_and_archive | 7 фильмов + внешние строки | горячий слой 5 slug, архив tmdb [2,3,5,9] |
| deferred_delete_and_purge_script | seed + сборка | до purge 8 slug, после — удалены |
| archive_search_validates_query | пустой/короткий `q` | 400 |
| promote/demote | admin JWT, slug | фильм переезжает между PG и архивом |

## Что ещё покрыть

- P1 `archive_admin_endpoints_reject_user_and_guest` — `POST /admin/archive/promote/{slug}`, `/admin/archive/demote`: без токена 401, `role=user` 403.
- P1 `restore_on_open_is_rate_limited_or_single_flight` — `POST /archive/entities/{slug}/restore`: 10 параллельных вызовов → одна строка в `entities`, один запрос в TMDB (уникальный slug/`external_ids.tmdb`).
- P1 `promote_publishes_event_only_after_commit` — промоушен при падении TMDB/БД: событие EventBus не публикуется, `data` = только id.
- P2 `promote_unknown_slug_is_404` — `POST /admin/archive/promote/{slug}` с несуществующим slug.
- P2 `demote_keeps_user_interests_entity` — `/admin/archive/demote`: фильм в `user_interests` (как `en-used`) не уходит в архив.
- P2 `archive_search_pagination_edges` — `GET /archive/search?limit=0|101|offset>total` → 400/пустая страница.
- P2 `archive_search_unicode_and_yo` — `q=ёжик`/`ежик`, эмодзи, `%` и `_` в запросе.
- P2 `build_with_empty_dump_keeps_previous_archive` — пустой дамп не затирает архив (защита размера).
- P3 `archive_entity_card_has_cache_headers` — `GET /archive/entities/{slug}`: ETag/Cache-Control.
- P3 `archive_stats_counts_match_index` — `GET /archive/stats` после demote/promote.
- Нагрузочные сценарии: `GET /archive/search?q=` (oha, 20 VU, 2 мин) — p95 < 150 мс, ≥ 100 RPS на 2 ГБ/2 ядра, RSS процесса < 600 МБ; `GET /archive/entities/{slug}` (k6, 50 RPS константно) — p95 < 80 мс; restore — не больше 1 RPS, проверить, что очередь не растёт.

## Оценка
- **Нужен ли:** все 6 ценные — это единственное покрытие холодного архива и TMDB-возврата (риск потери данных при сборке). Тесты большие («сценарные»): падение одного assert скрывает остальное — кандидат разбить `build_splits_hot_layer_and_archive` на сборку и чтение. Устаревших/Meili-зависимых нет.
- **Дыры:**
  - Не проверен причина `skipped.reason = no_tmdb` у demote (есть в доке).
  - Промоушен «скелетом» без TMDB-ключа и с TMDB проверен только через restore, не через `/admin/archive/promote`.
  - События/ISR после promote/restore (публикация `publish::run`) не проверяются.
  - Конкурентные restore одного slug (два посетителя одновременно) — только последовательный повтор.
  - `GET /admin/search/indexes` для индекса `archive` — не в этой сюите.
- **Нагрузка:** `GET /archive/search` (публичный, полнотекст по большому индексу), `POST /archive/entities/{slug}/restore` (внешний TMDB + лимит в час — проверить поведение лимита под параллельными запросами).
