---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/src (юнит, #[cfg(test)])
---
# Юнит — app

Юнит-тесты крейта `nexus` (бинарник и `lib`): сторож запросов, релизы, нагрузочная утилита поиска книг. Запуск: `cargo test -p nexus --lib --bins` (в `make test-fast` попадает только `--lib`; тесты бинарника `books_load` идут в полном `make test`/CI). **9 тестов** в 4 файлах. БД не нужна; `fsutil` пишет во временный каталог.

## Покрытие по темам

### Сторож запросов — `guard.rs` → ⚠ нет в доке (см. коммит «Инцидент с зависшим запросом»)
| Файл::тест | Что проверяет |
|---|---|
| guard::classifies_paths | «долгие» пути без таймаута: `/ws`, перестройка индекса, тьютор; свой лимит тела: аватар, вложения чата, обложка; остальные — общие лимиты |

### Релизы — `release/` → [[Catalog — архив и публикация]] (⚠ сам механизм релизов в доке не описан)
| Файл::тест | Что проверяет |
|---|---|
| release::versions::relative_paths | относительный путь симлинка на версию (`../releases/index/a/catalog`) |
| release::fsutil::names_and_paths_are_checked | имена релизов/томов без `..`, `/`, скрытых; `safe_relative` отклоняет `../` и абсолютные пути |
| release::fsutil::hardlink_copy_shares_inodes_and_replace_keeps_old | копия дерева жёсткими ссылками (общие inode), атомарная запись не меняет старую версию, переключение симлинка `current` |

### Нагрузка на поиск книг — `books_load.rs` (`make bench-books`)
| Файл::тест | Что проверяет |
|---|---|
| books_load::stats_nearest_rank | перцентили p50/p95/p99/max методом nearest-rank |
| books_load::stats_single_and_empty | пустой ряд → `None`, один замер |
| books_load::parses_proc_status | разбор `/proc/self/status` (RSS, anon, file, пик) |
| books_load::parses_options | `--seconds/--threads/--limit`, значения по умолчанию, ошибки на `0`, пропуск значения, неизвестный флаг |
| books_load::scenarios_are_not_empty | у каждого сценария есть запросы |

## Тестовые данные
- **Без БД**: `fsutil` пишет дерево релиза во временный каталог (файлы → жёсткие ссылки, симлинк `current`); имена-ловушки: `..`, `a/b`, `.hidden`, абсолютный путь `/etc/passwd`, `../x`.
- `guard::classifies_paths` — набор путей: `/ws`, перестройка индекса, тьютор, аватар, вложения чата, обложка, обычный `/api/v1/catalog/...`.
- `books_load` — ряды замеров `[]`, `[x]`, 100 значений; текст `/proc/self/status` (VmRSS, RssAnon, RssFile, VmHWM); аргументы `--seconds 0`, `--threads` без значения, `--foo`.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| release::fsutil::names_and_paths_are_checked | `..`, `a/b`, `.x`, `/abs`, `../x` | отказ |
| books_load::parses_options | `--seconds 0` | ошибка |
| books_load::stats_single_and_empty | `[]` | `None` |

## Что ещё покрыть
- P1 `release_unpack_rejects_symlink_escape` — архив релиза с симлинком наружу каталога; `bundle.rs`.
- P1 `release_upload_requires_release_token` — `tokens.rs`: без/с чужим токеном → 401/403; эндпоинт загрузки релиза.
- P1 `guard_body_limit_applies_to_unlisted_upload_paths` — новый путь загрузки не обходит общий лимит тела.
- P2 `client_errors_rejects_oversized_and_rate_limits` — `POST /client-errors`: лимит тела, частота, без хранения PII.
- P2 `release_switch_keeps_previous_on_failure` — сбой посреди переключения оставляет старый `current`.
- P2 `dumps_rotation_keeps_n_latest` — `dumps.rs`.
- P3 `books_load_percentiles_match_reference` — property-тест против сортировки.

### Нагрузочные сценарии
- Обобщить `books_load`/`scripts/bench/cards.sh` в общий bench: `GET /api/v1/catalog/search` (30 → 100 RPS, 3 мин, p95 < 150 мс), `GET /catalog/entities/{slug}` (200 RPS, p95 < 50 мс), `/catalog/people` (50 RPS); RSS < 1,5 ГБ из 2 ГБ, CPU на 2 ядрах.
- Сторож запросов: 20 медленных запросов параллельно — остальные эндпоинты не деградируют (p95 обычного GET < 2× базового).

## Оценка
- **Ценные**: `fsutil::*` (path traversal при распаковке релизов на прод), `guard::classifies_paths` (ошибка = обрыв WS или перестройки индекса по таймауту).
- **Нужен ли `books_load`**: тесты проверяют саму утилиту бенчмарка, а не продукт. Оставить: это **уже готовая основа для нагрузочных тестов** (p50/p95/p99, RSS, потоки). Её можно расширить на другие горячие эндпоинты.
- **Дыры**: `client_errors.rs` (приём ошибок фронта) без тестов; `release/bundle.rs`, `store.rs`, `dumps.rs`, `tokens.rs`, `upload.rs`, `client.rs` без юнитов (HTTP — `app/tests/release.rs`); `bench.rs` без тестов.
- **Нагрузочные кандидаты**: обобщить `books_load` до общего «bench» по `GET /catalog/search`, `/catalog/entities/{slug}`, `/people`.
