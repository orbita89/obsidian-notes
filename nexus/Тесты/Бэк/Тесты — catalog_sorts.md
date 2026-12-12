---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/catalog_sorts.rs
---
# Тесты — catalog_sorts

Ручные правки сортировок (закрепить / исключить), «Выбор редакции», вкладки и настройки известности людей, сортировка «Топ» с порогами вида. Без перестройки индекса — правки действуют сразу.
Запуск: `make test-one T=catalog_sorts`. **4 теста.** Фикстуры `fixtures/catalog.sql`; индекс во временном каталоге (`Dir`, удаляется в `Drop`), строится `catalog::index::sync::rebuild(Target::All)`; `entity_stats` заливаются SQL; токены через `dev/login`.

## Покрытие по эндпоинтам/темам

### Ручные правки сортировок
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `overrides_pin_and_exclude_per_sort` | `user` — 403; `sort=soon` и удалённая `title` — 400; `book/trending` — 400; сущность чужого раздела (игра в фильмах) — 404; повтор места — 400; одна сущность и в pinned, и в excluded — 400; PUT 204, закреплённая сразу на месте только в своей сортировке; GET отдаёт набор; исключение из `popular` уменьшает `total`, но текстовый поиск и другие сортировки её находят; `{}` — сброс | [[Catalog — API#Ручные правки сортировок (часть «Сортировок»)\|GET/PUT /admin/ranking/kinds/{kind}/sorts/{sort}/overrides]], [[Catalog — API#Поиск (Tantivy)\|GET /search]] |

### «Выбор редакции»
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `editorial_sorts_by_score_with_overrides` | Без баллов — пустая выдача `sort=editorial`; `editorial_score` 5 и 9 — 200, 11 — 400; порядок по баллу; балл в карточке; pinned/excluded поверх балла; балл одного вида не трогает другие; 0 убирает из выдачи | [[Catalog — API#«Выбор редакции» (2026-12-06)\|PATCH /admin/entities/{id} (editorial_score)]], `GET /search?sort=editorial`, overrides |

### Люди: вкладки, правки, настройки известности
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `people_tabs_overrides_and_ranking` | `/search/people?kind=book` / `movie`, `facets.kinds`; `kind=season` — 400; книги дают `fame>0`; overrides вкладки `person/movie`: 403 для `user`, неизвестный slug — 404, закрепление сразу; исключение на главной (`sorts/all`) уменьшает `total`, но поиск по имени находит; `GET /admin/ranking/kinds` — `mix_shares.actor=2`; предпросмотр `preview?tab=movie` без записи (`pinned`, `current_position`, `parts.director`), `tab=Bad` — 400; `PUT .../person/stream`: неизвестная роль — 400, настройки людей в строке `movie` — 400, `mix_shares.actor=0` убирает актёров с главной | [[Catalog — API#Люди\|Люди]], [[Catalog — API#Поиск (Tantivy)\|GET /search/people]], [[Catalog — API#Рейтинги и сортировки\|GET /admin/ranking/kinds, POST …/preview, PUT …/stream]] |

### «Топ»
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `top_sort_uses_kind_thresholds_and_pins` | Настройки `movie`: `top_min_imdb_votes=25000`; `weight_editorial=3.0` — 400, 1.0 — 200; фильм <25 000 голосов не в `sort=top`; `preview?sort=top` (`top_score>0`, `e_part=0`); закреплённая попадает даже ниже порога | [[Catalog — API#Рейтинги и сортировки\|PUT /admin/ranking/kinds/{kind}/stream, POST …/preview]], overrides |

## Тестовые данные
- Фикстура `catalog.sql` (через `test_utils::db(&MIGRATOR, &["catalog"])`): movie `dune-2021`, `dune-part-two-2024`; game `witcher-3` (чужой вид → 404 в overrides movie); book `dune-novel`; люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`.
- Состояние: `state(pool)` — временный каталог `nexus-sorts-<uuid>` в `temp_dir`, удаляется `Dir::drop`; `dev_login`; токены `token(state, login, role)` (admin, user для 403).
- Дополнительные данные в тестах: прямой `INSERT INTO entity_stats (entity_id, rank_score)` / `tmdb_votes`, PATCH `editorial_score`, настройки вида (`top_min_imdb_votes=25000`, `weight_editorial`).
- Хелперы: `send`, `slugs(uri) → (Vec<slug>, total)`, `people(query)`.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| `overrides_pin_and_exclude_per_sort` | `{"pinned":[{"slug":"dune-2021","position":1}]}`; sort `soon`, `title`, `book/trending`; `witcher-3` в movie; повтор slug; pinned+excluded одного; `{}` | 403 user; 400; 404; 400; 400; 204; `{}` очищает |
| `editorial_sorts_by_score_with_overrides` | `editorial_score` 5, 9, 11, 0, 3 | 200, 11 → 400, порядок по баллу |
| `people_tabs_overrides_and_ranking` | `excluded: ["net-takogo"]`, pin `timothee-chalamet` | 404 / 204; фасеты `{"book":1,"movie":2}` |
| `top_sort_uses_kind_thresholds_and_pins` | `weight_editorial` 3.0 / 1.0 | 400 / 200; закреп виден ниже порога |
- Проверяется в ответе: `items[].slug`, `total`, `pinned/excluded` в GET overrides, `facets.kinds`, `top_score`, `e_part` в preview.

## Что ещё покрыть
**P1**
- `overrides_require_token` — PUT/GET `/admin/ranking/kinds/{kind}/sorts/{sort}/overrides` без токена → 401.
- `overrides_limit_1000_positions` — 1000 → 204, 1001 → 400 (защита памяти слоя Б).
- `overrides_survive_full_rebuild` — после `POST /admin/search/indexes/catalog/rebuild` закреп/исключение на месте.

**P2**
- `overrides_position_zero_and_negative` — `position: 0`, `-1`, больше `total` → 400 / в конец.
- `overrides_deleted_entity_is_dropped` — `DELETE /admin/entities/{id}` закреплённой: выдача без «дыр», GET overrides без неё.
- `overrides_for_series_book_painting` — по одной сортировке каждого вида.
- `parallel_overrides_put_last_wins` — 2 параллельных PUT → итог = один из целых наборов, не смесь.
- `rank_kind_stream_events_shape` — `PUT /admin/ranking/kinds/{kind}/stream`: шаги SSE, финальное событие, 400 до старта потока.
- `admin_ranking_get_and_preview_other_kinds` — `GET /admin/ranking`, `POST /admin/ranking/kinds/book/preview`.
- `editorial_score_boundaries` — `-1`, `10`, `10.5`, `null` (сброс).
- `pinned_respects_filters_and_hidden` — закреплённая скрытая (`active=false`) сущность не появляется в `/search`.

**P3**
- `split_people_tabs_test` — разбить `people_tabs_overrides_and_ranking` на 3–4 теста.
- `overrides_get_unknown_kind_400` — `kind=comic`.

### Нагрузочные сценарии (сервер 2 ГБ / 2 ядра)
| Эндпоинт | Профиль | Метрика |
|---|---|---|
| `GET /search?kind=movie&sort=top|editorial|popular` с 1000 pinned/excluded | oha `-c 20 -z 2m` | p95 < 120 мс, RPS ≥ 200 |
| `GET /search/people?tab=…` без `q` | k6 30 VU 3 мин | p95 < 150 мс |
| PUT overrides во время чтения | 1 запись/с + 20 VU чтения | p95 чтения стабилен, нет 5xx |

## Оценка
- **Нужен ли:** все 4 ценные — это единственная проверка ручных правок и «Топа»/«Выбора редакции», логика сложная и регрессирует незаметно. Дублей нет; `people_tabs_overrides_and_ranking` слишком большой (5 тем в одном тесте) — при падении сложно понять причину, стоит разделить.
- Комментарии про «По названию убрана (2026-12-06)» — проверка 400 на `title` остаётся полезной, пока фронт может слать старое значение.
- **Дыры:**
  - 401 (без токена) для overrides/ranking не проверен — только 403.
  - `GET /admin/ranking` и общий (не по виду) балл — нет теста в этой сюите (`/admin/ranking/preview`, `/admin/ranking/stream` из доки в роутерах не найдены — ⚠ сверить доку).
  - Лимит ≤1000 позиций в PUT overrides, позиция 0/отрицательная — не проверены.
  - `PUT /admin/ranking/kinds/{kind}/stream` — формат SSE-потока (события, шаги) не проверяется, только статус.
  - Overrides для `series`, `book`, `painting` (кроме 400 на `book/trending`) не проверены.
  - Персистентность правок после перестройки индекса (`rebuild`) — не проверена.
- **Нагрузочные кандидаты:** `GET /search?sort=top` / `editorial` / `popular` с правками (наложение pinned/excluded на каждый запрос), `GET /search/people` без `q` (чередование ролей).
