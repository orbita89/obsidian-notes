---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: modules/catalog/src (юнит, #[cfg(test)])
---
# Юнит — catalog

Юнит-тесты крейта `catalog`: валидация метаданных, поиск и сортировки (Tantivy + слой Б в RAM), книги (импорт, читалка, ранги), медиа, ИИ-тьютор, архив. Запуск: `cargo test -p catalog --lib`. **126 работающих тестов** в 37 файлах + **34 теста в 4 файлах, которые не компилируются** (модули не подключены, см. «Оценка»). БД не нужна; индексы пишутся во временные каталоги (`std::env::temp_dir()`), картинки и дампы собираются в памяти.

> [!warning] Мёртвые тесты
> `works/index.rs` (4+1), `people_idx/index.rs` (4), `books/index.rs` (19), `books/sidecar.rs` (7) лежат в git, но **не объявлены** через `mod` (`lib.rs` и `books/mod.rs` их не подключают). `cargo test` их не видит: 34 теста никогда не запускаются.

## Покрытие по темам

### Метаданные сущности — `metadata.rs` → [[Catalog — API#Сущности, люди, теги|PUT/POST /admin/entities]]
| Файл::тест | Что проверяет |
|---|---|
| metadata::movie_is_normalized | страны в верхний регистр без дублей, `age_rating` обрезан |
| metadata::empty_object_is_valid_for_every_kind | `{}` годится для всех видов, кроме сезона |
| metadata::season_needs_a_number | у сезона обязателен `number ≥ 0`; `episode_count ≥ 1`; поле `seasons` у сезона запрещено |
| metadata::fields_of_another_kind_are_rejected | `isbn` у фильма → `unknown field` (400) |
| metadata::wrong_types_and_ranges_are_rejected | неверные типы, `runtime_min 0`, страна `USA`, неизвестный статус, пустая платформа, массив вместо объекта |
| metadata::trailers_accept_links_and_objects_and_keep_order | трейлеры: ссылки YouTube (watch, youtu.be, nocookie/embed) и Rutube → `{provider,id}`, порядок сохраняется; пустой список убирается |
| metadata::trailers_reject_other_sites_wrong_ids_and_books | Vimeo, чужой домен, неверный id, лишние поля, больше 5, строка вместо массива, трейлеры у книги → ошибка |
| metadata::studios_awards_trivia | нормализация студий/наград/фактов; пустые списки убираются; студии только у кино и сериалов |
| metadata::studios_awards_trivia_limits | лимиты: студий ≤ 20 (≤ 120 символов), фактов ≤ 30 (≤ 1000), наград ≤ 50, год 1880–2100, лишние поля награды |
| metadata::isbn_checksum | ISBN-10/13: контрольная сумма, `x` → `X`, дефисы убираются |
| metadata::book_public_read_is_kept_only_when_true | `public_read: false` не хранится, не-bool → ошибка — [[Catalog — API#Читалка]] |
| metadata::book_libgen_source_is_checked | `libgen`: непустые файлы, md5 в нижнем регистре, без дублей и лишних полей |
| metadata::written_year_takes_last_plausible_year | год написания из строки: последний правдоподобный год, будущее и мусор → `None` |
| metadata::book_written_year_is_derived_from_written | `written_year` вычисляется из `written`, ручной игнорируется |
| metadata::book_keeps_llm_markup_keys | ключи разметки `books_llm.py` (`title_raw`, `collection`, `kind`, `archive_reason`) принимаются (раньше админка падала с 400) |

### Общая валидация — `validate.rs`, `site_pages.rs`, `ai.rs`, `scripts.rs`
| Файл::тест | Что проверяет |
|---|---|
| validate::slugs | slug: латиница, цифры, одиночные дефисы, ≤ `MAX_SLUG` |
| validate::strings | обязательные/необязательные строки, обрезка, длина в символах |
| validate::urls | только http(s) с хостом; `javascript:`, `ftp:`, пробелы → ошибка |
| validate::roles | роль в титрах: нижний регистр, `_` не в начале |
| site_pages::slug_rules | slug страниц сайта `/pages/{slug}` — ⚠ нет в доке |
| ai::hint_hides_the_key | ключ провайдера ИИ показывается как `sk-…1234` — [[Catalog — API#ИИ и скрипты]] |
| ai::slugs_and_inputs_are_checked | slug провайдера, пустые ключи, `workers 0`, `base_url ftp://` → ошибка |
| scripts::registry_patterns_compile_and_ids_are_unique | regex флагов скриптов компилируются, id уникальны — [[Catalog — API#ИИ и скрипты]] |
| scripts::args_are_built_only_from_valid_flags | аргументы `books-llm` только из разрешённых флагов; инъекция `x; rm -rf /`, неизвестный флаг, неверный тип → ошибка; ровно один скрипт |

### Публичный поиск (параметры) — `search.rs` → [[Catalog — API#Поиск (Tantivy)|GET /catalog/search]]
| Файл::тест | Что проверяет |
|---|---|
| search::blend_alternates_two_others_and_a_book_then_drains | смешанная выдача: 2 работы + 1 книга, потом остаток; смещения на 2-й странице |
| search::several_kinds | `kind` повтором и через запятую, без дублей; неизвестный вид → `validation` (400) |
| search::several_countries | страны ISO-2, регистр не важен; `USA`, кириллица, `ZZ` → 400 |
| search::filters | `year` против `year_from/to`, обратный диапазон, пустая студия, `role` без `person`, неверный slug, неизвестная форма книги → 400 |
| search::steps_follow_options | шаги переиндексации: works, people, + ISR при `revalidate` — [[Catalog — API#Поиск и индексы]] |

### Индекс каталога (слой А/Б) — `index/*` → [[Catalog — поиск (Tantivy)]]
| Файл::тест | Что проверяет |
|---|---|
| index::sidecar::manual_rank_is_global_and_relative_inside_a_facet | ручное место — глобальное, внутри фасета (жанра) — относительное — [[Catalog — поиск (Tantivy)#Ручные правки сортировок]] |
| index::sidecar::kinds_split_the_one_index_and_book_forms_apply_to_books_only | фильтр по видам в одном индексе; сборники книг только по фильтру формы |
| index::sidecar::sorts_cover_all_visible_entities | сортировки Recommended/Trending/TopRated/Awarded/New; фильтры страны, год премии, без наград, год, `only_ords` |
| index::sidecar::text_facets_match_query_terms | термы фасетов (студия, slug студии, премия+год, человек+роль) совпадают с термами запроса |
| index::sidecar::hints_count_per_kind_without_bitmaps | подсказки фасетов (студии) считаются по виду |
| index::sidecar::manual_rank_lifts_only_strong_text_matches | ручное место поднимает только сильные текстовые совпадения |
| index::sidecar::popular_title_match_beats_obscure_exact_title | популярное совпадение по названию выше малоизвестного точного |
| index::sidecar::title_match_beats_people_only_match | совпадение по названию выше совпадения только по составу |
| index::sidecar::hints_count_inside_a_kind_and_prefer_prefix_matches | подсказки: префиксные выше, счёт внутри вида, издатели, музеи |
| index::sidecar::narrow_and_wide_filters_give_the_same_order | узкий и широкий фильтр дают один порядок (Rating/Popular/Recommended) |
| index::sidecar::snapshot_round_trips | снимок слоя Б сохраняется и загружается через mmap, выдача та же |
| index::overrides::pin_moves_first_to_third | закрепление на место 3 — [[Catalog — API#Ручные правки сортировок (часть «Сортировок»)]] |
| index::overrides::excluded_disappears_and_total_drops | исключённый пропадает, `total` уменьшается |
| index::overrides::pin_beyond_end_goes_last_and_beyond_page_is_counted | место за концом → в конец; `total` верный на короткой странице |
| index::overrides::pin_outside_filter_or_rejected_is_skipped | закреплённый вне фильтра не показывается |
| index::overrides::editorial_lists_only_its_items_in_order | «Выбор редакции» и топ: только свои элементы по порядку — [[Catalog — API#«Выбор редакции» (2026-12-06)]] |
| index::overrides::several_pins_keep_their_places | несколько закреплений держат места |
| index::people_sidecar::orders_roles_and_text_ties_follow_fame | люди: сортировка по известности/имени, фильтр роли и вида работ, счётчики вкладок — [[Catalog — поиск (Tantivy)#Люди: известность, вкладки, правки]] |
| index::people_sidecar::snapshot_round_trips | снимок людей сохраняется и загружается, роли не смешиваются с видами |
| index::types::title_sort_orders_digits_latin_cyrillic | ключ сортировки по названию: кириллица → латиница → цифры, без букв — в конце |
| index::types::text_hash_changes_with_text_only | хеш текста меняется только от текста (не от оценок и тегов): лишней переиндексации нет |
| index::schema::title_key_term_is_stable_and_short | FNV-1a ключ названия стабилен (смена формата = смена схемы) |
| index::schema::schema_has_only_the_agreed_fields | в схеме ровно 8 согласованных полей |
| index::query::terms_are_aligned_stems_and_raw_words | термы запроса: стем и исходное слово, стоп-слова |
| index::refs::refs_round_trip_through_file | справочник студий (лого) и тегов сохраняется в файл и читается |
| index::columns::columns_round_trip_without_copy | колонки через mmap без копирования; неверная длина → ошибка, не паника |
| index::collect::spaces_do_not_overlap | номера людей и сущностей в общем коллекторе не пересекаются |

### Поиск людей — `people_search.rs` → [[Catalog — API#Люди]]
| Файл::тест | Что проверяет |
|---|---|
| people_search::mix_shares_from_settings | доли ролей на главной `/people` из настроек (режиссёры ×3, авторы скрыты) |
| people_search::mix_alternates_roles_and_actors_get_double_share | чередование ролей, актёрам двойная доля |
| people_search::mix_pages_are_contiguous_and_skip_exhausted_roles | страницы смешанной выдачи стыкуются, закончившиеся роли пропускаются |

### Книги → [[Catalog — API#Читалка]], [[Catalog — импорты и данные]]
| Файл::тест | Что проверяет |
|---|---|
| books::reader::public_books_are_open_to_guests_private_only_to_vip_and_admin | `public_read` — всем; иначе гость → 401, User/Author → 403, Vip/Admin → ok |
| books::reader::archive_paths_cannot_escape_directories | путь в `.arx` без `..`, `/`, `//`, не `.zip` (path traversal) |
| books::reader::prune_drops_oldest_files_over_the_limit | кэш EPUB чистит старые файлы сверх лимита |
| books::reader::prune_removes_stale_tmp_and_empty_volume_dirs | удаляются брошенные `.tmp-*` и пустые каталоги томов, идущие извлечения не трогаются |
| books::reader::extracts_epub_from_real_archive_when_available | извлечение EPUB из настоящего `.arx` — **только при `BOOKS_TEST_ARX`**, в CI ничего не делает |
| books::search::search_params_map_to_the_index_query | параметры поиска книг → запрос индекса |
| books::search::filters_books_never_have_give_an_empty_result | студия/награды/страны для книг → пустой результат |
| books::search::book_form_param | `book_form`: список, `all`, неизвестная → ошибка |
| books::cassandra::row_maps_to_book_and_drops_document_fields | строка Cassandra → книга: авторы без дублей и «неизвестен», жанры, ISBN, языки, лишние поля отброшены |
| books::cassandra::bad_isbn_and_missing_fields_do_not_lose_the_book | плохой ISBN не теряет книгу; пустое название → пропуск |
| books::cassandra::year_falls_back_to_written_date | год из даты написания |
| books::cassandra::cover_path_must_be_a_plain_folder_and_file | путь обложки `папка/файл`, без `..` и скрытых |
| books::cassandra::slugs_go_from_title_to_surname_to_hash | slug: название → +фамилия → +номер → хеш; `[litres]` убирается; иероглифы → `book-` |
| books::cassandra::avif_size_reads_the_largest_ispe_box | размер AVIF по крупнейшему `ispe` |
| books::cassandra::languages_are_normalized | `RU/rus/ru-RU` → `ru` |
| books::slug::source_tags_are_stripped | метки источников (`[litres]`, `(СИ)`) убираются, `(Том 1)` остаётся |
| books::slug::candidates_go_base_year_surname_number_hash | порядок кандидатов slug |
| books::slug::dirty_slugs_are_detected | «грязные» slug (метка источника, ISBN) находятся |
| books::slug::meaningful_counts_base_year_surname | число осмысленных кандидатов |
| books::ranks::list_lines_are_parsed_and_header_skipped | разбор списка «Название — Автор» |
| books::ranks::surnames_match_across_forms | сопоставление авторов: инициалы, латиница, транскрипция, порядок |
| books::ranks::titles_match_short_and_alternative_forms | названия с подзаголовками и альтернативами |
| books::ranks::rank_is_the_line_number_and_wrong_author_gets_nothing | ранг = номер строки, издание с обложкой первым, чужой автор/не найдено/повтор учитываются |
| books::dump::splits_statements_outside_strings_and_comments | разбор MySQL-дампа LibGen |
| books::dump::reads_create_table_columns | колонки из `CREATE TABLE` |
| books::dump::parses_insert_values_with_mysql_escapes | значения `INSERT` с экранированием |
| books::genres::known_codes_are_named_and_unknown_skipped | коды жанров → названия |
| books::archive::snapshot_round_trips_through_json | снимок книги для архива через JSON |
| books::tests::russian_languages | распознавание русского языка |
| books::tests::authors_are_split_and_surname_name_pairs_merged | разбиение авторов LibGen |
| books::tests::rows_map_by_column_names | строка LibGen → книга; скрытые и нерусские пропускаются |
| books::tests::invalid_isbn_is_dropped_not_the_book | плохой ISBN выбрасывается, книга остаётся |

### Медиа (постеры, трейлеры) — `media/pick.rs`, `tmdb.rs`, `admin/covers.rs` → [[Catalog — импорты и данные]]
| Файл::тест | Что проверяет |
|---|---|
| media::pick::rutube_skips_full_movies_sequels_and_other_years | Rutube: не полный фильм, не сиквел, не обзор, нужный год |
| media::pick::rutube_needs_trailer_word_and_entity_title | нужно слово «трейлер» и название; скрытые видео пропускаются |
| media::pick::rutube_rejects_games_mods_and_remasters_seen_in_real_runs | регрессия на реальных ошибках: игры, моды, ремастеры отклоняются, настоящие трейлеры проходят |
| media::pick::rutube_requires_year_when_there_is_a_remake | при ремейке нужен год |
| media::pick::normalize_handles_case_punctuation_and_yo | нормализация для сравнения |
| media::pick::poster_prefers_russian_then_votes | постер: русский, затем по голосам |
| media::pick::trailer_must_be_official_youtube_trailer | TMDB: только официальный YouTube Trailer, самый ранний |
| media::pick::tmdb_match_checks_year | совпадение TMDB по году |
| media::pick::igdb_picks_launch_trailer_and_year | IGDB: launch-трейлер и год |
| tmdb::export_lines_without_video_rounded | разбор gz-экспорта TMDB, видео отбрасываются |
| tmdb::imdb_ratings_tsv | разбор рейтингов IMDb |
| admin::covers::cover_goes_to_the_existing_path_then_to_the_library_path | путь загружаемой обложки, защита от `..` — [[Catalog — API#Сущности, люди, теги|PUT /admin/entities/{id}/cover]] |
| admin::covers::only_avif_is_accepted | принимается только AVIF (не HEIC/JPEG) |

### Архив → [[Catalog — архив и публикация#Холодный архив]]
| Файл::тест | Что проверяет |
|---|---|
| archive::pipeline::top_k_keeps_the_best_and_breaks_ties_by_slug | топ-K иностранных (ничьи по slug) |
| archive::pipeline::russian_locale_is_cyrillic_in_title | «русское» = кириллица в названии |
| archive::pipeline::dump_rows_are_parsed_by_header | разбор CSV-дампа, отбраковка строк |
| archive::index::legacy_index_is_read_and_recreated | индекс старой схемы читается, `recreate` переводит на новую без перезапуска |
| archive::enrich::slugs_like_the_import_script | slug как в скрипте импорта |
| archive::enrich::fields_from_tmdb | поля из TMDB при возврате из архива |
| archive::enrich::credits_crew_by_role_then_cast_by_order | состав: команда по ролям, актёры по порядку |

### Публикация, справочники, студии — `publish.rs`, `directory.rs`, `studios.rs`
| Файл::тест | Что проверяет |
|---|---|
| publish::paths_follow_frontend_routes | пути ревалидации совпадают с маршрутами фронта (`/films`, `/books`, сезоны, люди, теги, премии) — [[Catalog — архив и публикация#Публикация правок (`publish::run`)]] |
| publish::long_path_lists_are_counted | длинный список путей в логе — «6 страниц» |
| directory::year_tail_is_split_off | `oscar-2024` → премия + год (AwardDirectory) |
| directory::plain_and_short | `overviews`: HTML убирается, пробелы схлопываются |
| directory::long_is_cut_by_sentence_or_word | длинное описание режется по предложению или слову |
| studios::free_slugs | свободный slug студии |

### ИИ-тьютор — `tutor/*` → [[Catalog — API#ИИ-обсуждения («тьютор»)]]
| Файл::тест | Что проверяет |
|---|---|
| tutor::prompt::system_mentions_book_progress_and_summary | системный промпт: книга, прогресс, сводка |
| tutor::prompt::window_keeps_last_turns_and_starts_with_user | окно истории: последние ходы, начинается с пользователя |
| tutor::prompt::long_answers_are_clipped_in_history | длинные ответы обрезаются в истории |
| tutor::prompt::question_with_quote_and_chapter | вопрос с цитатой и главой |
| tutor::templates::person_ignores_default_and_has_own_builtin | у людей свой встроенный шаблон |
| tutor::templates::works_tags_and_studios_have_own_builtins | свои шаблоны у видов, тегов, студий |
| tutor::templates::kind_overrides_default_which_overrides_builtin | приоритет: вид > default > встроенный |
| tutor::templates::render_and_unknown_placeholders | подстановка, неизвестные плейсхолдеры находятся |
| tutor::llm::deltas_and_usage_from_both_protocols | стрим OpenAI и Anthropic: дельты и токены |

### Не компилируются (мёртвые)
| Файл | Тестов | Что проверяли |
|---|---|---|
| works/index.rs | 4 (`sorts_and_filters`, `text_search_exact_typo_and_facets`, `delete_and_cards`, `museums_and_publishers_facets_by_kind`) | старый отдельный индекс работ |
| people_idx/index.rs | 4 (`exact_name_beats_fuzzy_and_typo_is_found`, `role_filter_sort_and_counts`, `latin_name_prefix_and_delete`, `schema_version_change_recreates_index`) | старый индекс людей |
| books/index.rs | 19 (поиск книг: AND, стемминг, опечатки, префиксы, фильтры, сортировки, страницы, ранги, rebuild, фасеты…) | старый отдельный индекс книг |
| books/sidecar.rs | 7 | старый слой Б книг (заменён `index/sidecar.rs`) |

## Тестовые данные
- **Без БД**: Tantivy-индексы пишутся в `std::env::temp_dir()` (свой подкаталог на тест), слой Б — в RAM; картинки (постеры/обложки) и дампы (TMDB/Wikidata JSON, EPUB) собираются в памяти. `books::reader::extracts_epub_from_real_archive_when_available` читает настоящий `.arx` только при `BOOKS_TEST_ARX` (в CI — холостой).
- **Моки**: `mockall` в зависимостях `catalog` (dev); в `directory.rs` — реализации справочников; внешних HTTP (TMDB, LLM-провайдеры тьютора) юниты не вызывают — разбор на зафиксированных JSON-строках.
- **Типовые входы**: metadata — неверные типы полей, год 0/3000, отрицательная длительность, пустые массивы; поиск — `limit` 0/101, неизвестный `kind`, запрос из одних стоп-слов, длинный запрос > `MAX_QUERY_TERMS`, кириллица/`ё`/опечатки; книги — пути `../`, роли User/Vip/Admin, `public_read`; скрипты — флаги вне белого списка.

| Тест (группа) | Данные на входе | Ожидаемо |
|---|---|---|
| metadata::* | metadata фильма с `runtime: -1`, сезона с `episodes` без номера | 400 с полем |
| search::* | `kind=film,unknown`, `limit=101` | 400 / зажим |
| index::types::title_sort_orders_digits_latin_cyrillic | `1984`, `Dune`, `Дюна` | кириллица < латиница < цифры |
| books::reader::* | роль User без `public_read`; путь `../../etc` | 403; отказ |
| scripts::args_are_built_only_from_valid_flags | `--offset 10; rm -rf` | отказ; `SCRIPTS.len()==1` |

## Что ещё покрыть
- P1 `ranking_scores_are_monotonic_in_votes_and_rating` — `ranking.rs`/`index/weights.rs`: формула сортировок (регрессия выдачи).
- P1 `index_sync_rebuild_swaps_only_above_min_percent` — `SEARCH_REINDEX_MIN_PERCENT`: shadow-индекс меньше порога не заменяет текущий.
- P1 `pg_user_eraser_removes_personal_data` — `directory::PgUserEraser` при удалении аккаунта; `DELETE /auth/me`.
- P1 `admin_endpoints_reject_non_admin` — `/admin/entities`, `/admin/pages`, `/admin/covers` для User/Vip/Author → 403.
- P1 `site_pages_builtin_about_apps_cannot_be_deleted` — `DELETE /admin/pages/{slug}` → 409/400.
- P2 `entity_update_bumps_updated_at_and_reindexes` — Flat First: любое изменение бумпает `entities.updated_at`.
- P2 `entity_event_published_after_commit_with_ids_only` — `PUT /admin/entities/{slug}`.
- P2 `seasons_episodes_in_metadata_validated` — серии в `metadata.episodes`.
- P2 `awards_slug_year_parsing` — `oscar` / `oscar-2024` / `oscar-abc`.
- P2 `people_search_preview_no_n_plus_one` — один запрос на список.
- P2 `search_unicode_emoji_query_does_not_panic`.
- P2 удалить мёртвые `works/`, `people_idx/`, `books/index.rs`, `books/sidecar.rs`, перенеся `typo_and_prefix_queries_match` в `index/`.
- P3 `banners_jobs_fragments_roundtrip`.
- P3 `title_sort_key_property_idempotent` — proptest.

### Нагрузочные сценарии
- `GET /api/v1/catalog/search` — k6: 20 → 80 RPS ступенями по 1 мин; p95 < 150 мс, ошибки < 0,1 %, RSS (Tantivy mmap) < 1,5 ГБ.
- `GET /catalog/entities/{slug}` — oha 300 RPS, 2 мин; p95 < 40 мс (PG, без кэша карточек).
- `GET /catalog/books/{slug}/read` — 10 параллельных читателей, разные книги: p95 < 800 мс, нагрузка на диск.
- Перестройка индекса во время 30 RPS поиска: p95 поиска не растёт > 2×.
- Тьютор (стрим LLM): 20 одновременных долгих соединений не блокируют пул (5 соединений PG на тест не применимо — смотреть прод-пул).

## Оценка
- **Ценные**: `metadata::*` (каждое правило = возможный 400 в админке), `search::*` (валидация публичного поиска), `index::*` (ядро выдачи), `books::reader::*` (права и path traversal), `scripts::args_are_built_only_from_valid_flags` (инъекция команд), `admin::covers::*`, `media::pick::*` (регрессии на реальных данных).
- **Устаревшие / мёртвые**: 4 файла выше — старые индексы до объединения в `index/`. Код и тесты не собираются, но лежат в git и вводят в заблуждение. Признак: `books/index.rs::keys_fold_case_punctuation_and_yo` ждёт порядок «цифры < латиница < кириллица», а действующий `index::types::title_sort_orders_digits_latin_cyrillic` — «кириллица < латиница < цифры». **Рекомендация: удалить `works/`, `people_idx/`, `books/index.rs`, `books/sidecar.rs`** (по разрешению; полезные сценарии `books/index.rs` — опечатки, AND, префиксы — перенести в тест `index/` или в `app/tests/catalog_index.rs`, если их там нет).
- **Дублирующие**: `index::sidecar::{manual_rank_is_global…, narrow_and_wide…, snapshot_round_trips}` — копии из мёртвого `books/sidecar.rs` (исчезнут вместе с ним). `books::cassandra::slugs_go_from_title_to_surname_to_hash` и `books::slug::candidates_go_base_year_surname_number_hash` частично пересекаются.
- **Холостой тест**: `books::reader::extracts_epub_from_real_archive_when_available` в CI всегда проходит без проверок (нет `BOOKS_TEST_ARX`). Оставить как ручной, но знать, что настоящее извлечение из `.arx` в CI не проверяется.
- **Политика в тесте**: `scripts::args_are_built_only_from_valid_flags` проверяет `SCRIPTS.len() == 1` («одна цель — один скрипт»). Второй скрипт уронит тест намеренно.
- **Дыры (юнит-уровень)**: `ranking.rs`, `people_ranking.rs`, `rank_kinds.rs`, `index/weights.rs` (формулы баллов сортировок), `index/sync.rs` (синхронизация/перестройка), `index/search.rs`, `entities.rs`, `seasons.rs`, `awards.rs`, `banners.rs`, `jobs.rs`, `fragments.rs`, `people_search::preview` (SQL с JOIN к `entity_stats`) без юнитов; проверить HTTP-сюиты (`catalog.rs`, `catalog_index.rs`, `catalog_sorts.rs`, `people_tantivy.rs`, `seasons.rs`, `awards.rs`). `directory::PgUserEraser` (удаление личных данных при удалении аккаунта) — без теста.
- **Нагрузочные кандидаты**: `GET /catalog/search` (Tantivy + слой Б, смешанная выдача), `GET /catalog/entities/{slug}` (карточка), `GET /catalog/people` (смешивание ролей), `GET /catalog/books/{slug}/read` (извлечение EPUB из `.arx`, диск), тьютор (стрим LLM, долгие соединения). Для книг уже есть `make bench-books` ([[Юнит — app]]).
