---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/books.rs
---
# Тесты — books

Импорт книг из дампа LibGen (`catalog::books::import`, CLI `nexus books import`) и карточка импортированной книги через API. Запуск: `make test-one T=books`. **2 теста**, фикстур нет: встроенный mysqldump-текст `DUMP` во временном файле (`TempFile`). Доку — [[Catalog — импорты и данные#LibGen — `nexus books import`]].

## Покрытие по эндпоинтам/темам

### Импорт LibGen
| Тест | Что проверяет | Эндпоинт / доку |
|---|---|---|
| `imports_russian_books_with_authors_and_is_idempotent` | Разбор дампа (схема, две вставки, экранирование `\'`, NULL, скрытая строка `del`). `ImportReport`: 6 строк, 4 русских, 3 книги, 4 файла, 3 человека, 4 роли. Два файла одной работы → одна книга, данные от первого (slug транслитом, `release_date` из года, обложка `libgen.is/covers`, `metadata.pages/publisher/libgen.files`); metadata проходит `metadata::validate` для Book. Один автор на две книги, два автора по порядку (`position`). Повторный запуск: `known=4`, ничего не создаёт. | [[Catalog — импорты и данные#LibGen — `nexus books import`]] |
| `limit_and_dump_without_schema` | Дамп без `CREATE TABLE` — порядок колонок `UPDATED_COLUMNS`; `limit=2` ограничивает импорт (2 книги, 1 автор). | там же |

### Карточка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `imports_russian_books_with_authors_and_is_idempotent` | `GET /entities/master-i-margarita` → 200, в ответе автор. | [[Catalog — API#Сущности\|GET /entities/{slug}]] |

## Тестовые данные

- Фикстур нет (`test_utils::db(..., &[])`): вход — встроенный MySQL-дамп LibGen `DUMP` (таблица `updated`) во временном файле `TempFile` (удаляется в `Drop`).
- Строки дампа: id 1/2 — «Мастер и Маргарита» (fb2 1990 и pdf 2005, Булгаков) → одна книга `master-i-margarita`, `release_date 1990-01-01`; id 3 `Dune` (English) — пропускается; id 4 «Белая гвардия; роман '1925'» с экранированной кавычкой и `NULL`-полями, язык `rus`; id 5 «Двенадцать стульев» с двумя авторами `Ильф И.; Петров Е.`; id 6 `Visible='del'` — пропускается.
- Проверки: slug, дата, авторы в `entity_credits` в порядке `["Ильф И.", "Петров Е."]`, карточка `GET /api/v1/catalog/entities/master-i-margarita` 200, повтор импорта: `known = 4`, книг 3. Второй тест — `limit` и дамп без `CREATE TABLE` (хелпер `set(row, name, value)`).

## Что ещё покрыть

- P1 `libgen_import_does_not_overwrite_manual_edits` — повторный импорт не затирает правки админки (`title`, `description`) у существующей книги.
- P2 `libgen_import_rejects_malformed_insert` — обрезанный `INSERT`, незакрытая кавычка → ошибка без частичной записи (транзакция).
- P2 `libgen_import_unicode_titles_and_emoji` — эмодзи/комбинирующие символы в `Title` → корректный транслит slug.
- P2 `libgen_slug_collision_gets_numbered_slug` — две разные книги с одинаковым названием и разными авторами.
- P2 `libgen_import_bumps_updated_at` — правка через импорт меняет `entities.updated_at` (Flat First).
- P3 `libgen_import_reports_skipped_reasons` — счётчики пропусков (язык, `del`, пустое название).
- Нагрузочные сценарии: импорт дампа 100 тыс. строк — время, пиковая RSS < 500 МБ (2 ГБ сервер), не блокирует `GET /entities/{slug}` (параллельно k6 20 RPS, p95 < 100 мс).

## Оценка
- **Нужен ли:** под вопросом. По памяти проекта основной путь книг — Cassandra (`books_cassandra.rs`) и чистка `books_llm.py`; если импорт LibGen больше не используется на проде, сюита тестирует фактически устаревший путь. Уточнить, жив ли `nexus books import`; если нет — удалить вместе с кодом. Если жив — тесты дешёвые и ценные (идемпотентность).
- **Дыры:** не проверены книги с нерусским `Language` кроме English, пустой автор, слишком длинные поля (обрезка ≤300), битый дамп.
- **Нагрузка:** нет (CLI, офлайн). Можно замерить время импорта большого дампа как бенчмарк, но не нагрузочный тест.
