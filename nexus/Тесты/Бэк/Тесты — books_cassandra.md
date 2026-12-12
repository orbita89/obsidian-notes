---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/books_cassandra.rs
---
# Тесты — books_cassandra

Книги библиотеки Cassandra: импорт (`catalog::books::cassandra`), книжный поиск на Tantivy (слой А + слой Б), ручной порядок книг, админка индекса, читалка EPUB, замена обложки. Запуск: `make test-one T=books_cassandra`. **6 тестов** (5 `#[tokio::test]` + 1 `#[test]`). Фикстур нет: временная «библиотека» `Library` (`metadata/1-9.jsonl` с 4 книгами + битая строка, минимальный AVIF), временные `search_index_dir`, `book_covers_dir`, `public_url = http://nexus.test`. Доку: [[Catalog — импорты и данные#Cassandra — `nexus books cassandra DIR`]], [[Catalog — поиск (Tantivy)]].

## Покрытие по эндпоинтам/темам

### Импорт Cassandra
| Тест | Что проверяет | Эндпоинт / доку |
|---|---|---|
| `imports_library_and_is_idempotent` | `Report`: 5 строк, 2 пропуска (битая JSON-строка, пустой title), 3 книги, 3 человека, 4 роли, 3 жанра, 1 обложка скопирована. Поля книги: slug, аннотация → description, `release_date` из `year`, `cover_url` + размеры из AVIF `ispe`, `external_ids.cassandra`, `metadata` (series, language, written/written_year, words, file archive/path/size); metadata валидна для админки. Переводчик — роль `translator`; жанр FB2 → тег `kind=genre`, неизвестный код пропущен. Повтор: `known=3`, ничего не создаёт. Карточка `GET /entities/sobache-serdtse` — описание, автор, серия. | [[Catalog — импорты и данные#Cassandra — `nexus books cassandra DIR`]], [[Catalog — API#Сущности\|GET /entities/{slug}]] |

### Поиск книг (Tantivy)
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `book_search_is_answered_by_the_books_index` | `index::sync::rebuild(Kinds[Book])` = 3 документа. `/search?kind=book`: префикс недописанного слова, авторы и `cover_width` в строке выдачи, точный `total`; поиск по автору; фильтр `person`+`role` (author/translator); `has_cover`; «ё» = «е»; чужой фильтр `studio` → пусто, не ошибка. Подсказки `/search/tags?kind=book` (count, kind=genre), `/search/publishers`. `/entities/{slug}/neighbors` в ряду автора, `/entities/{slug}/similar` по жанру. | [[Catalog — API#Поиск (Tantivy)\|GET /search, /search/tags, /search/publishers]], [[Catalog — API#Сущности\|neighbors / similar]] |

### Ручной порядок и админка индекса
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `manual_ranks_order_book_listings_without_reindexing` | `books::ranks::replace_all` + `apply_ranks` сразу меняют `sort=recommended` (слой Б в RAM, без переиндексации); в выдаче с фильтром места относительные. Админский `/admin/entities?kind=book` из индекса в ручном порядке, с флагами `active/visible`, поиск по `q`, `active=false` из PG. `POST /admin/books/sidecar` → 202; `GET /admin/books/index` — 403 user, 200 admin (docs, поля, sidecar, операция); `POST /admin/books/index/cache` → 204. | [[Catalog — API#Поиск и индексы\|/admin/books/sidecar, /admin/books/index, /admin/books/index/cache]], [[Catalog — API#Сущности, люди, теги\|GET /admin/entities]] |
| `rank_list_file_is_parsed_like_the_progress_list` (unit) | `ranks::parse_list`: шапка файла пропускается, строки «Название — Автор». | [[Catalog — импорты и данные#Ручной порядок — `nexus books ranks FILE`]] |

### Читалка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `book_reader_serves_private_books_only_to_vip_and_admin` | GET закрытой книги: гость 401, user/author 403, vip/admin проходят → 503 (нет `.arx`); HEAD — только проверка прав (200 vip, 403 user); книга без файла / несуществующая → 404; `metadata.public_read` открывает гостю. | [[Catalog — API#Читалка\|GET/HEAD /books/{slug}/epub]] |

### Обложка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `book_cover_is_replaced_in_place` | 403 user; 400 `not_avif` на JPEG; замена по тому же пути (URL прежний, размеры новые, файл перезаписан, временных файлов не остаётся); книга без обложки → `manual/<id>.avif`. | [[Catalog — API#Сущности, люди, теги\|POST /admin/entities/{id}/cover]] |

## Тестовые данные

- Фикстур нет: `library()` строит временную библиотеку Cassandra (JSON-строки + каталог с `.arx`/обложками, `Library` с `Drop`): id 1 «Собачье сердце» (Булгаков, жанры `prose_rus_classic` + неизвестный `unknown_code`, серия «Московские повести» №2, АСТ, 1987, обложка `1-9/1.avif` 600×900); id 2 «Мастер и Маргарита» (переводчик «Иван Переводчиков», Эксмо, 1967); id 3 «Ёжик в тумане» (Козлов, `child_tale`); id 4 с пустым названием `"   "` — пропускается.
- `test_utils::state_with_config(pool, library.config())`, индекс книг пересобирается `catalog::index::sync::rebuild(Target::Kinds([Book]))`. Токены: `admin@example.com`/admin, `user@example.com`/user, для читалки — vip. `avif(w,h)` генерирует картинку для замены обложки.
- Проверки: `external_ids = {"cassandra": 1}`, обложка `out-covers/1-9/1.avif`, поиск `q=собач`, `q=булгаков` (total 2), `person=…&role=translator`, `has_cover=true`, `q=ежик` находит «Ёжик», `studio=Pixar` → 0, `/search/tags`, `/search/publishers?q=эк`, `neighbors`, `similar`; ручные ранги без переиндексации; EPUB только vip/admin.

## Что ещё покрыть

- P1 `book_epub_private_returns_403_for_user_and_401_for_bad_token` — `GET /books/{slug}/epub`: guest/user 403, битый токен 401, `public_read` — 200.
- P1 `book_epub_path_traversal_in_internal_path_is_rejected` — `internal_path = "../../etc/passwd"` в библиотеке → 400/404, файл вне архива не читается.
- P1 `admin_books_index_endpoints_require_admin` — `/admin/books/index`, `/index/rebuild`, `/index/merge`, `/index/cache`, `/admin/books/sidecar`: user → 403.
- P1 `book_cover_upload_rejects_non_image_and_oversize` — `PUT /admin/entities/{id}/cover`: не-AVIF/огромный файл → 400, старая обложка сохраняется.
- P2 `books_search_limit_edges` — `GET /search?kind=book&limit=0|101` → 400, `offset` за концом → пустые items.
- P2 `book_annotations_crud_owner_only` — `/books/{slug}/annotations`: чужие заметки не видны и не удаляются (403/404).
- P2 `book_tutor_requires_auth` — `/books/{slug}/tutor` гостю 401.
- P2 `manual_rank_override_for_unknown_slug_is_404` — `/admin/ranking/kinds/book/sorts/{sort}/overrides`.
- P2 `index_rebuild_concurrent_calls_conflict` — два `POST /admin/books/index/rebuild` одновременно → второй 409.
- P3 `epub_supports_range_and_etag` — `Range`/`If-None-Match` → 206/304.
- Нагрузочные сценарии: `GET /search?kind=book&q=` (k6, ramp до 30 VU, 5 мин) — p95 < 200 мс, ≥ 80 RPS; `GET /books/{slug}/epub` (oha, 5 параллельных, 1 мин) — память не растёт > 300 МБ, p95 TTFB < 500 мс; rebuild индекса под фоном 20 RPS чтения — p95 поиска < 400 мс.

## Оценка
- **Нужен ли:** все ценные; это основной путь книг. `manual_ranks_…` сильно перегружен (ранги + админский список + индекс) — стоит разделить. Тест на читалку проверяет только права: успешная отдача EPUB (200 + конвертация из `.arx`) не покрыта — нет фикстуры архива.
- **Дыры:**
  - `GET/PUT /admin/books/ranks` по HTTP (тест зовёт функции напрямую), `POST /admin/books/index/rebuild` и `/merge` — без тестов.
  - Читалка: нет теста на успешные 200 и кэш EPUB; нет 401 на HEAD гостем.
  - Обложка: гость 401, размер > 10 МБ, неизвестный id → 404.
  - `/books/{slug}/tutor` — не здесь (см. другие сюиты).
- **Нагрузка:** `GET /search?kind=book` (горячий, большой индекс ~50k+ книг), `GET /books/{slug}/epub` (CPU/диск: распаковка `.arx` и сборка EPUB на слабом сервере 2 ГБ/2 ядра), подсказки `/search/tags|publishers`.
