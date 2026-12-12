---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/catalog.rs
---
# Тесты — catalog

Главная HTTP-сюита модуля `catalog` (~4000 строк): публичное чтение, админка сущностей/людей/тегов, права, поиск Tantivy, перестройка индекса, публикация правок (SSE + ISR), статика, связи, похожие, скрытые сущности, TMDB/IMDb-статистика, оценки Nexus, премии в поиске.
Запуск: `make test-one T=catalog` (один тест — `F=<имя>`). **61 тест** (`#[tokio::test]`).
Фикстуры: `fixtures/catalog.sql` (5 сущностей: `dune-2021`, `dune-part-two-2024`, `dune-novel`, `witcher-3`, `no-date`; 4 человека; теги `sci-fi`, `fantasy`, `unused`). Контексты: `Ctx::new` (индекс построен), `Ctx::unindexed`, `Ctx::without_search` (без `SEARCH_INDEX_DIR`). Фейки: `FakeIsr` (локальный axum-сервер `POST /_isr/revalidate`, проверяет `Bearer isr-test-secret`), `fake_gz_files` (дампы TMDB/IMDb в gzip). Токены — `POST /api/v1/auth/dev/login`.

См. также: [[Catalog — API]], [[Catalog — поиск (Tantivy)]], [[Catalog — архив и публикация]].

## Покрытие по эндпоинтам/темам

### Публичное чтение: сущности
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `list_entities_newest_first_with_pagination` | 200; `total=5`, `limit=20`, `offset=0` по умолчанию; порядок «новые сверху»; `limit=2&offset=1`; клэмп `limit=1000→100`, `offset=-5→0` | [[Catalog — API#Сущности\|GET /entities]] |
| `list_entities_filters` | Фильтры `kind`, `tag`, `tag+kind`, `year`; `?q=` → 400 `code=use_search`; несуществующий тег → пустая страница; админский `q` — ILIKE без учёта регистра, `%` экранируется (не шаблон LIKE); админский список без `sort` — по uuidv7 desc, `total` точный | [[Catalog — API#Сущности\|GET /entities]], [[Catalog — API#Сущности, люди, теги\|GET /admin/entities]] |
| `list_entities_rejects_bad_filters` | 400 на `kind=comic`, `year=0`, `year=abc`; тело ошибки `{"error"}` с упоминанием поля | [[Catalog — API#Сущности\|GET /entities]] |
| `entity_card_with_tags_and_credits` | Поля карточки, `metadata`, теги, титры по `position` (режиссёр раньше актёра), `character_name`; 404 `"not found"` | [[Catalog — API#Сущности\|GET /entities/{slug}]] |
| `old_slug_resolves_to_current_entity` | Триггер `entity_slug_history`: старый slug отдаёт карточку с новым slug; возврат старого slug удаляет запись из истории | [[Catalog — API#Сущности\|GET /entities/{slug}]] |
| `book_metadata_gets_written_year` | `metadata.written_year` книги выводится в списке рядом с `release_date` | [[Catalog — API#Сущности\|GET /entities?kind=book]] |
| `cards_read_postgres_without_search` | Карточки сущности/человека читаются из PG без индекса; правка в обход API (UPDATE people) видна сразу и в титрах сущности; 404 | [[Catalog — API#Сущности\|GET /entities/{slug}]], [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /people/{slug}]] |
| `admin_changes_are_visible_in_cards` | После PATCH сущности/человека и DELETE карточки сразу свежие; смена slug — старый адрес отдаёт новый slug; фото человека в титрах; удалённая работа уходит из фильмографии | там же + админка |
| `new_cards_are_available_right_after_create` | Созданные сущность и человек сразу доступны (404 → 200); после добавления титра обе карточки показывают связь | там же + админка |
| `entity_neighbors_random_and_cover_size` | `neighbors`: prev/next в выдаче `sort=new`, края — `null`, фильтр `kind`, работа вне выдачи и неизвестный slug — `{null,null}` (не 404); `sort=random` и плохой тег — 400; `cover_width/height` в поиске, соседях, карточке; `sort=random&limit=1` — одна работа, `total` как обычно; PATCH: размеры без `cover_url` или неполные — 400, новая картинка без размеров стирает их | [[Catalog — API#Сущности\|GET /entities/{slug}/neighbors]], [[Catalog — API#Поиск (Tantivy)\|GET /search]], PATCH `/admin/entities/{id}` |
| `similar_entities_by_shared_tags` | Тот же `kind`, ≥1 общий тег, порядок по `rank_score`, затем дате; связанные (сиквел) исключаются; `limit` по умолчанию 12, клэмп до 24; без тегов — пустая страница; 404 на неизвестный; `limit=abc` → 400 | [[Catalog — API#Сущности\|GET /entities/{slug}/similar]] |

### Публичное чтение: люди и теги
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `people_list_and_search` | Алфавитный порядок, `total`, `q` — подстрока, пагинация | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /people]] |
| `person_card_with_filmography` | Фильмография новые сверху, роль, вид; человек без работ — `credits: []`; 404 | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /people/{slug}]] |
| `tags_list_with_counts` | `entities_count` по фикстурам, карточка тега: `kind`, `description`, `by_kind` (сумма = count, пустые виды не выводятся); 404 | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /tags, /tags/{slug}]] |
| `tags_list_filtered_by_entity_kind` | `?entity_kind=` оставляет теги с активными работами вида; вместе с `?kind=genre`; неизвестный вид — 400; скрытие сущности убирает тег из раздела и из `by_kind` | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /tags]] |

### Права
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `admin_endpoints_require_admin` | 14 админских ручек (entities CRUD, tags, credits, relations, people, tags): без токена — 401, `user` и `author` — 403; данные не изменились | [[Catalog — API#Сущности, люди, теги\|/admin/entities*, /admin/people*, /admin/tags*]] |

### Админка: сущности
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `create_entity` | 201; обрезка `title`, пустое `description` → `null`, ISBN без дефисов, дубли тегов схлопываются; минимальный набор полей → `metadata={}` | [[Catalog — API#Сущности, люди, теги\|POST /admin/entities]] |
| `create_entity_validates` | 400 на slug, пустой title, `javascript:` в `cover_url`, чужие/неверные ключи `metadata` по виду, `runtime_min=0`, `countries` не alpha-2, `metadata` не объект, неизвестные теги (список в ошибке), неизвестный `kind`, лишнее поле; транзакция откатывается; занятый slug — 409 | [[Catalog — API#Сущности, люди, теги\|POST /admin/entities]] |
| `update_entity` | PATCH: непереданные поля не меняются, `null` очищает, `metadata` целиком; смена slug + редирект старого; `metadata` по виду — 400; смена `kind` — 400; занятый slug — 409; неизвестный id — 404 | [[Catalog — API#Сущности, люди, теги\|PATCH /admin/entities/{id}]] |
| `delete_entity` | 204 без тела; карточка 404; титры удалены каскадно; повтор — 404 | [[Catalog — API#Сущности, люди, теги\|DELETE /admin/entities/{id}]] |
| `set_entity_tags` | Замена набора, порядок в ответе; неизвестный тег — 400 и набор не меняется; пустой набор; неизвестная сущность — 404 | [[Catalog — API#Сущности, люди, теги\|PUT /admin/entities/{id}/tags]] |
| `add_and_delete_credits` | 201; дубль — 409 (и для роли без персонажа — UNIQUE NULLS NOT DISTINCT); неизвестный `person_id` — 400 `person not found`; неверная роль — 400; неизвестная сущность — 404; удаление чужого титра через другую сущность — 404; 204, повтор — 404 | [[Catalog — API#Сущности, люди, теги\|POST/DELETE /admin/entities/{id}/credits]] |
| `legacy_metadata_tmdb_keys_are_dropped` | Старые `metadata.popularity/vote_count` принимаются и молча отбрасываются | [[Catalog — API#Сущности, люди, теги\|PATCH /admin/entities/{id}]] |
| `relations_show_in_both_cards` | PUT связи: 200 с лентой `related`; ISR обеих карточек; обратная сторона видит `prequel`; повтор или зеркальный дубль — 409 `conflict`; приквел пишется как сиквел наоборот, без даты — в конце; ремейк виден с обеих сторон; DELETE 204/404; удаление сущности убирает связи и пересобирает связанные | [[Catalog — API#Сущности, люди, теги\|PUT/DELETE /admin/entities/{id}/relations]] |
| `relations_validate` | Связь с собой — 409 `self_relation`; неизвестный `to_id`, вид `spinoff`, без `to_id`, `position=-1` — 400; неизвестная сущность — 404; DELETE без `?kind=` — 400 | там же |

### Админка: люди и теги
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `people_crud` | POST 201 / дубль slug 409 / пустое имя 400; PATCH `null` очищает, остальное на месте; занятый slug 409; DELETE убирает из титров, повтор 404; PATCH удалённого 404 | [[Catalog — API#Сущности, люди, теги\|/admin/people, /admin/people/{id}]] |
| `people_photos_gallery` | `photos` — галерея с `position`, `photo_url` = первое; замена порядка, `photo_url` игнорируется при `photos`; одно `photo_url` → галерея из одного; `[]` очищает; 400: http, пробелы, пустая строка, >20 фото | [[Catalog — API#Сущности, люди, теги\|PATCH /admin/people/{id}]] |
| `genres_are_tags_with_kind` | `kind` по умолчанию `tag`, `genre`; неизвестный `mood` — 400; жанры первыми в карточке; смена вида тега → ISR всех карточек с тегом (в фоне); `/tags?kind=genre` / `tag`, `?kind=mood` — 400 | [[Catalog — API#Сущности, люди, теги\|POST/PATCH /admin/tags]], [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /tags]] |
| `tags_crud` | 201; дубль 409; не-латинский slug 400; переименование; смена slug на занятый 409; DELETE снимает тег со всех сущностей, повтор 404 | [[Catalog — API#Сущности, люди, теги\|/admin/tags, /admin/tags/{id}]] |
| `tag_description_edit_skips_republish` | Правка только `description` → ISR одной страницы `/tags/{slug}`; прежнее имя — ничего не пересобирается; переименование — ISR карточек в фоне | [[Catalog — API#Сущности, люди, теги\|PATCH /admin/tags/{id}]] |
| `admin_edits_tag_description` | `description` обрезается при создании, видно публично; не передано — сохраняется; `null` стирает | POST/PATCH `/admin/tags`, GET `/tags/{slug}` |

### Скрытые сущности и видимость
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `inactive_entity_is_hidden_from_public_reads` | Скрытая: нет в списке, карточка и `similar` — 404 гостю, нет в похожих, фильмографии, счётчиках тегов; админу — 200 с `active=false`; `/admin/entities?active=false`; включили — всё вернулось | GET `/entities*`, `/people/{slug}`, `/tags`, [[Catalog — API#Сущности, люди, теги\|GET /admin/entities]] |
| `person_with_only_hidden_works_is_hidden` | Человек со всеми скрытыми работами — 404 и не в списке (админу 200); человек без работ виден; после удаления скрытой работы снова виден | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /people, /people/{slug}]] |
| `create_hidden_entity_and_directory` | Создание с `active=false`; `EntityDirectory::by_slug` не видит скрытую, `by_ids` — видит, `by_slugs` пропускает | POST `/admin/entities`; directory `EntityDirectory` (см. [[Catalog — события и зависимости]]) |
| `unreleased_tmdb_films_are_hidden_until_soon` | TMDB-фильмы: ≤ soon_days — видны со статусом `soon`, позже и без даты — 404; не TMDB — `announced`; будущие не в общих списках, `sort=new` без будущих, `sort=soon` только будущие; админ видит `visible=false`; ручное включение | [[Catalog — API#Сущности\|GET /entities, /entities/{slug}]] |

### Поиск (Tantivy)
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `search_returns_503_when_index_dir_is_not_set` | Без `SEARCH_INDEX_DIR`: `/search` и перестройка — 503 `search is temporarily unavailable`; запись в админке работает | [[Catalog — API#Поиск (Tantivy)\|GET /search]] |
| `search_after_reindex` | Без индекса — пустая выдача; после перестройки: опечатка, оригинальное название, поиск по имени режиссёра, фильтры `kind`/`year`/`tag`, точный `total` при любом offset, `offset=5000`; инъекция в `tag` — 400; повторная перестройка | [[Catalog — API#Поиск (Tantivy)\|GET /search]] |
| `search_filters_and_sorts` | `year_from/year_to`, `studio` (точно, без регистра), `studio_slug`, `publisher`, `country` (alpha-2, ИЛИ, с `,` и повтором), `person`+`role`; `sort=new/soon`, `sort=title` — 400; подсказки студий (`q`, `limit`, `kind`, `logo_url`), издателей (логотип по студии с тем же именем), тегов по виду; 400 на противоречивые фильтры, `role` без `person`, пробелы | [[Catalog — API#Поиск (Tantivy)\|GET /search, /search/studios, /search/publishers, /search/tags]], [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /studios/{slug}]] |
| `search_follows_admin_changes` | Создание, смена slug тега, `metadata.studios`, удаление доезжают до индекса (опрос `search_until`) | GET `/search` + админка |
| `index_entities_without_full_reindex` | Запись мимо API не в индексе; `{slugs}`/`{ids}` → `{indexed, removed}`; скрытая уходит; 400 на пустой/оба/неверный slug; неизвестный slug — 200, `removed=0`; 401/403 | [[Catalog — API#Поиск и индексы\|POST /admin/search/entities]] |
| `search_hits_have_no_card` | В выдаче нет вложенного поля `card` | GET `/search` |
| `search_skips_hidden_and_sorts_by_stats` | `sort=recommended/trending/top_rated` по `entity_stats`; `imdb_rating`, `release_status` в выдаче; `sort=votes` — 400; скрытая уходит из выдачи и из перестройки | GET `/search` |
| `search_sorts_by_nexus_ratings` | `EntityRatings::set/replace_all` → `sync_ratings` → `sort=popular/rating`; `nexus_rating` в строке выдачи; `apply_card_ratings` применяется сразу (округление 8.25→8.3) | GET `/search`; directory `EntityRatings` |
| `search_award_facets` | `award`, `awarded=true`, `award_year`, `sort=awarded`; кириллический slug премии — 400 | GET `/search` |
| `search_several_kinds` | `kind` повтором и через запятую — ИЛИ; И с другими фильтрами; общий порядок; неизвестный тип рядом с верным — 400 | GET `/search` |
| `people_search_ranks_by_fame` | `person_stats.fame`/`known_for` после перестройки (точные числа); ранжирование тёзок по известности; без `q` — чередование ролей `mix_order`, `facets.known_for`; `works_count`, `top_works`; латиница с опечаткой; 400 на `known_for=Actor` и инъекцию; PATCH `original_name` сразу в индексе | [[Catalog — API#Поиск (Tantivy)\|GET /search/people]], PATCH `/admin/people/{id}` |

### Перестройка индекса (функция `catalog::search::reindex`, не HTTP)
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `reindex_is_one_atomic_commit` | Дважды подряд: `indexed=4` (без книг), `previous_count`, `deleted=[]`, поиск видит всё | функция; ⚠ в доке `POST /admin/search/reindex` — в коде роута нет, актуально [[Catalog — API#Поиск и индексы\|POST /admin/search/indexes/{id}/rebuild]] |
| `reindex_refuses_to_switch_to_much_smaller_index` | <80% — 409 с «80%», старый индекс остаётся; `force` — переключается | там же; [[Catalog — поиск (Tantivy)#Синхронизация и перестройка]] |
| `reindex_without_size_check_when_min_percent_is_zero` | `SEARCH_REINDEX_MIN_PERCENT=0` — переключается без `force` | там же |
| `reindex_switches_at_exactly_80_percent` | Название врёт: проверяется 75% при пороге 75 (граница включительно) | там же |
| `reindex_revalidates_all_static_pages` | После перестройки ISR `{"all": true}`; `people_indexed=3` | там же |
| `reindex_while_running_is_409` | `ReindexLock` занят — 409, после release — 200 | там же |

### Публикация правок (SSE + ISR) и статика
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `update_stream_reports_db_search_and_isr` | `text/event-stream`, `x-accel-buffering: no`; события `plan` → `step` → `done`; шаги `db/search/isr`; ISR старого и нового адреса + страниц участников; поиск уже видит правку | [[Catalog — API#Сущности, люди, теги\|PATCH /admin/entities/{id}/stream]], [[Catalog — архив и публикация#Публикация правок (`publish::run`)]] |
| `update_stream_rejects_bad_input_before_streaming` | 400 / 409 / 404 / 401 до начала потока | там же |
| `update_stream_reports_skipped_and_failed_steps` | Без поиска и ISR — `skipped`; ISR 500 — `failed` с «500», `ok=false`, запись в БД сохранена | там же |
| `admin_writes_revalidate_static_pages` | Обычные PATCH и DELETE шлют ISR карточки | PATCH/DELETE `/admin/entities/{id}` |
| `admin_regenerates_static_pages_by_kind` | Без ISR — 503; неизвестный раздел — 400 без запроса во фронт; 202 и тело `{all, kind, missing}` для `book`, `person`, `missing=true`, всего сайта; `/admin/static/pages` — 204 с `{paths}` | [[Catalog — API#Статика (ISR)\|POST /admin/static/regenerate, /admin/static/pages]] |
| `static_generation_is_refused_on_readonly_and_when_busy` | `STATIC_PAGES_READONLY`: регенерация — 409 `static_readonly`, во фронт ничего; `/static/pages` работает; фронт 409 — 409 `static_busy` | там же |
| `static_paths_are_listed_by_keyset` | Токен `ISR_SECRET` (нет/неверный — 401); неизвестный вид — 400; keyset по `after` даёт тот же набор, что одна страница; скрытые не попадают; люди — `/people/...` | ⚠ нет в доке: `GET /internal/static/paths` |

### Статистика TMDB/IMDb и «активные» (функции `catalog::tmdb`, не HTTP)
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `stats_refresh_from_tmdb_and_imdb` | `run_stats`: дамп TMDB → popularity (видео пропускаются), IMDb → рейтинг/голоса по `imdb_id`, балл у всех 5; данные в карточке; повтор — 0 изменений | функция; ⚠ `POST /admin/tmdb/stats/stream` из [[Catalog — API#Рейтинги и сортировки]] в роутерах не найден |
| `active_rebuild_by_count_keeps_soon_and_manual` | `run_active(count)`: отрицательный — ошибка; топ по баллу + все «скоро», ручные (`active_manual`) не трогаются; поиск и счётчики тегов обновлены; `person_credit_counts` сходится с фактом | функция; ⚠ `POST /admin/tmdb/active/stream` — то же |

## Тестовые данные
- **Фикстура** `app/tests/fixtures/catalog.sql` грузится не через `#[sqlx::test(fixtures)]`, а `test_utils::db(&nexus::MIGRATOR, &["catalog"])` (`#[tokio::test]`, своя БД на тест). Содержимое:
  - теги `sci-fi` («Научная фантастика»), `fantasy`, `unused` (без сущностей);
  - 5 сущностей: `dune-novel` (book, 1965, `pages: 896`), `dune-2021` (movie, `runtime_min: 155`), `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, «100% без даты», без даты — проверка `%` в ILIKE и сортировки NULL);
  - люди `denis-villeneuve` (с датой рождения), `timothee-chalamet`, `frank-herbert`, `nobody` (без работ);
  - титры: Шаламе actor «Пол Атрейдес» pos 1, Вильнёв director pos 0 (×2), Херберт author.
- **Контекст `Ctx`**: `Ctx::new` (индекс во временном каталоге `test_utils::with_index` → `IndexDir` удаляется в Drop, кэш `LocalStore`, полный `reindex` фикстур), `unindexed`, `without_search` (без `SEARCH_INDEX_DIR` → 503). `search_reindex_min_percent = 80` как в проде, `dev_login = true`.
- **Пользователи/роли**: токены через `POST /api/v1/auth/dev/login` `{login, role}` — `admin@example.com`/admin, плюс `user`, `author` для 403.
- **Хелперы**: `admin_send`, `entity_id/person_id/tag_id` (id по slug через публичные GET), `set_active`, `admin_entity_id`, `set_stats` (прямой UPDATE `entity_stats`), `add_tmdb_movie`, `fake_gz_files` (поддельные дампы TMDB/IMDb .gz), `search_until` (опрос ≤30 с + `reload_sidecar`), `wait_for_isr`.
- **Моки**: `FakeIsr` — фронтенд ISR, собирает пути ревалидации; внешние TMDB/IMDb заменены локальными gz-файлами. Фейковых справочников (`Arc::new(Fake…)`) нет — реальные `test_utils::directories`.
- **Входные данные / граничные значения**:

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| `list_entities_newest_first_with_pagination` | `limit=2&offset=1`, `limit=1000`, `offset=-5` | клэмп до 100 / 0, `{items,total=5,limit,offset}` |
| `list_entities_rejects_bad_filters` | `kind=comic`, `year=0`, `year=abc` | 400, `error` строка с именем поля |
| `create_entity` | book «Мессия Дюны», ISBN с дефисами, `pages: 256`, дубли тегов | 201, ISBN нормализован, 2 тега, `credits: []` |
| `create_entity_validates` | `slug: "New Movie"`, `title: "   "`, `cover_url: "javascript:alert(1)"`, `metadata.pages` у movie, `runtime_min: "долго"`/`0`, `countries: ["USA"]`, `metadata: "movie"`, `tags: ["sci-fi","nope","nada"]`, `kind: comic`, `rating: 10` | 400 с подстрокой поля; `slug: dune-2021` → 409 `"slug is already taken"` |
| `add_and_delete_credits` | дубль титра, роль без персонажа, чужой `person_id` | 409 / 400 `person not found` |
| `relations_validate` | связь с собой, `spinoff`, `position=-1` | 409 `self_relation` / 400 |
| `search_award_facets`, `search_sorts_by_nexus_ratings` | `entity_stats`, премии, оценки | фасеты/порядок |
- В ответе проверяются поля `id, slug, title, metadata, tags[], credits[] (position, character_name), cover_width/height, related, by_kind, entities_count, code`; в БД — каскад титров, `entity_slug_history`, откат транзакции при 400.

## Что ещё покрыть
**P1**
- `admin_static_and_index_endpoints_forbid_non_admin` — 401/403 (`user`, `author`) для `/admin/static/*`, `/admin/ranking*`, `/admin/search/indexes*`, `/admin/entities/{id}/stream`, `/admin/banners*`, `/admin/pages*`.
- `site_pages_builtin_cannot_be_deleted` — `DELETE /admin/pages/about|apps` → 409/400, свои страницы CRUD 201/200/204, `GET /pages/{slug}` 404 после удаления (коммит 9a8be1f).
- `admin_write_publishes_nothing_on_error` — Outbox из `test_utils::state` пуст после 400/409 на POST/PATCH `/admin/entities`; после успеха событие с `data` = только id.
- `hidden_entity_not_reachable_by_old_slug` — `GET /entities/{old_slug}` скрытой сущности → 404 (утечка через `entity_slug_history`).
- `cover_upload_rejects_oversize_and_non_image` — `POST /admin/entities/{id}/cover` >10 МБ → 413/400, не-картинка → 400.

**P2**
- `entity_field_length_limits` — `title` 300/301, `slug` 100/101, `description` тега 20000/20001 → 200/400 (`POST/PATCH /admin/entities`, `/admin/tags`).
- `create_entity_unicode_and_emoji_title` — «Амели 🎬», комбинирующие символы; ищется через `/search?q=`.
- `parallel_create_same_slug_one_wins` — 2 параллельных `POST /admin/entities` с одним slug → 201 + 409, не 500.
- `parallel_add_same_credit_one_wins` — то же для `POST /admin/entities/{id}/credits`.
- `updated_at_bumps_on_tags_credits_relations` — Flat First: `entities.updated_at` растёт после `PUT …/tags`, `POST …/credits`, `PUT …/relations`.
- `tags_unknown_id_404` — `PATCH/DELETE /admin/tags/{unknown}` → 404.
- `fragments_put_and_read` — `PUT /admin/entities/{id}/fragments` валидация + `GET /entities/{slug}/fragments`.
- `banners_public_list_only_active` — `GET /banners` vs `/admin/banners` CRUD.
- `static_status_and_stop` — `GET /admin/static/status`, `POST /admin/static/stop` (идемпотентный stop, 409 когда не идёт).
- `index_rebuild_http_202_and_409` — `POST /admin/search/indexes/{id}/rebuild`: 202, повтор 409, неизвестный id 404.
- `people_and_entities_pagination_edges` — `limit=0`, `limit=101`, `offset` > total → пустые `items`, `total` прежний (`/entities`, `/people`, `/search`).
- `delete_person_cascades_credits_and_republishes` — `DELETE /admin/people/{id}` → ISR карточек работ.

**P3**
- `search_explain_returns_score_breakdown` — `/admin/search/explain`.
- `tags_list_stable_order` — `GET /tags` детерминированный порядок.
- `error_body_shape_everywhere` — `{"error","code"}` на 404/409 каталога.
- Переименовать `reindex_switches_at_exactly_80_percent`.

### Нагрузочные сценарии (oha/k6; сервер 2 ГБ / 2 ядра)
| Эндпоинт | Профиль | Метрика |
|---|---|---|
| `GET /entities/{slug}` (случайные slug) | k6 ramp 0→50 VU за 1 мин, 5 мин плато | p95 < 80 мс, ≥300 RPS, пул PG не исчерпан |
| `GET /search?q=…&kind=movie` + фасеты | oha `-c 20 -z 2m`, словарь 1000 запросов | p95 < 150 мс, RSS < 600 МБ |
| `GET /entities/{slug}/similar` + `/neighbors` | вместе с карточкой (сценарий «страница») 30 VU | p95 < 120 мс |
| `GET /tags` | oha `-c 10 -z 1m` | p95 < 100 мс, размер ответа |
| PATCH тега с массой сущностей + чтение `/search` 20 VU | смешанный | p95 чтения не растёт >2×, нет 5xx |

## Оценка

**Нужен ли.** Сюита — основной страховочный слой каталога, почти все тесты ценные: проверяют статусы, валидацию, откат транзакций, ISR и видимость.
- Дублируют друг друга:
  - `people_search_ranks_by_fame` ≈ `catalog_index::people_search_is_answered_by_the_catalog_index` (те же фикстуры, те же ожидания `["denis-villeneuve","denis-extra"]`, `mix_order`, фасеты). Оставить один, в другом — только отличия (fame-числа, PATCH `original_name`).
  - `search_returns_503_when_index_dir_is_not_set` ≈ `catalog_index::search_without_index_dir_is_503`.
  - `reindex_is_one_atomic_commit` / `reindex_refuses_…` ≈ `catalog_index::rebuild_is_one_commit_and_the_size_guard_keeps_the_old_index`.
  - `admin_changes_are_visible_in_cards` и `new_cards_are_available_right_after_create` частично повторяют `update_entity`/`people_crud`/`add_and_delete_credits`; ценность — проверка «без кэша карточек», после отказа от кэша (см. память «no card cache») их можно слить.
  - `admin_edits_tag_description` и `tag_description_edit_skips_republish` пересекаются по PATCH описания.
- Устаревшие/подозрительные:
  - `search_hits_have_no_card` — проверяет отсутствие поля `card` из старой схемы (Meili/кэш карточек). Почти пустой регресс-тест; можно удалить или влить в `search_after_reindex`.
  - `reindex_switches_at_exactly_80_percent` — название не соответствует содержимому (проверяет 75%/75). Переименовать.
  - Блок `reindex_*` вызывает функцию напрямую с комментарием «как раньше делала админская ручка» — HTTP-ручки `/admin/search/reindex` больше нет, а в доке она осталась. Тесты нужны, но HTTP-слой (`/admin/search/indexes/{id}/rebuild`, 202, 409) здесь не проверен.
  - `legacy_metadata_tmdb_keys_are_dropped` — совместимость со старыми ключами; удалить, когда старые клиенты/скрипты уйдут.
  - Комментарий в `search_after_reindex` про «page/hitsPerPage» — терминология Meili.
- Время/флейки: много `search_until`/`wait_for_isr` с опросом до 30 с и `sleep(200ms)` для отрицательных проверок — источник медленности и флейков под нагрузкой (см. память «CI flaky under load»).

**Дыры (эндпоинты catalog без тестов в этой сюите).** Часть покрыта другими сюитами (`awards.rs`, `archive.rs`, `seasons.rs`, `ai_tutor.rs`, `ai_providers.rs`, `admin_scripts.rs`, `studios.rs`, `paintings.rs`, `books.rs`, `media.rs`) — сверить отдельно. Не видно тестов здесь для:
- `GET /admin/search/indexes/{id}/rebuild|merge` по HTTP (202/409 «уже идёт»), `/admin/search/sidecar`, `/sidecar/item`, `/admin/search/layout`, `/admin/search/explain` — частично только в `catalog_index` (readonly).
- `GET /admin/static/status`, `POST /admin/static/stop` — нет нигде в этой группе.
- `PUT /admin/entities/{id}/fragments`, `GET /entities/{slug}/fragments`, `POST /admin/entities/{id}/cover` (multipart, лимит 10 МБ), `GET /search/museums` (есть в `catalog_index`), `GET /banners`, `/admin/banners*`, `GET/PUT /admin/pages*`, `GET /pages/{slug}` (новый коммит 9a8be1f — проверить, есть ли тест).
- `GET /admin/ranking`, `/admin/ranking/kinds/{kind}/preview` для видов работ кроме `movie` и `person`.
- Права: 401/403 проверены только для 14 CRUD-ручек и `/admin/search/entities`; для `/admin/static/*`, `/admin/entities/{id}/stream` (только 401), `/admin/ranking*`, `/admin/search/indexes*` 403 от `user`/`author` здесь не проверен.
- 404 на `PATCH/DELETE /admin/tags/{id}` неизвестного id (есть только повторный DELETE), 404 на `GET /tags/{slug}` скрытого.
- События EventBus: ни один тест не проверяет `state.events.publish` от каталога (если каталог что-то публикует — см. [[Catalog — события и зависимости#События (EventBus)]]).
- Нет теста лимитов длины (`title` ≤300, slug ≤100, `description` тега ≤20 000) — только частные случаи.

**Кандидаты на нагрузочные тесты.**
- `GET /search` (с `q`, с фильтрами, `sort=random`), `GET /search/people`, подсказки `/search/studios`, `/publishers`, `/tags` — самые горячие, Tantivy + слой Б в памяти на сервере 2 ГБ/2 ядра.
- `GET /entities/{slug}` и `GET /people/{slug}` — карточки из PG без кэша (каждый ISR-рендер и каждый гость).
- `GET /entities/{slug}/neighbors` и `/similar` — на каждой карточке.
- `GET /tags` — без пагинации, весь список с счётчиками.
- `GET /internal/static/paths` — массовая генерация статики (keyset, большие объёмы).
- Сценарий «админ правит тег с 13 000 сущностей» — фоновая переиндексация + ISR под чтением.

## Журнал изменений
- **2026-12-11** — `people_search_ranks_by_fame` падал в CI (`left: [] right: ["denis-extra"]`). Причина: после f47a477 индекс людей после `PATCH /admin/people/{id}` обновляется в фоне, а тест читал поиск сразу. Это не баг кода. Последняя проверка теперь идёт через `ctx.search_until` с опросом до 30 с, как в остальных тестах фоновой публикации.
