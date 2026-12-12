---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/media.rs
---
# Тесты — media
CLI `nexus media fill | check` (`catalog::media::run_with`): заполнение и проверка постеров/трейлеров ([[Catalog — импорты и данные#Медиа — `nexus media`]]). Запуск: `make test-one T=media`. **5 тестов** (4 с БД, 1 `#[test]`). `FakeFinder` без сети: настраиваемые dead/unknown/nothing_found. Эндпоинтов нет.

## Покрытие по темам
| Тест | Что проверяет | Ссылка |
|---|---|---|
| fill_adds_only_what_is_missing | fill: пустому — постер + YouTube и Rutube, прочая metadata цела; ручное не перезаписано, добавлен только недостающий Rutube; книге — только обложка; повтор — 0 изменений | [[Catalog — импорты и данные#Медиа — `nexus media`\|fill]] |
| check_replaces_dead_links_and_keeps_unknown | check: мёртвые постер и YouTube заменены, «неизвестный» (сбой сети) Rutube и постер оставлены; в отчёте «постер (мёртв)» | check |
| check_removes_dead_links_even_without_replacement | нет замены → мёртвые постер (NULL) и трейлеры удаляются | check |
| dry_run_writes_nothing_and_slug_limits_scope | `dry_run` ничего не пишет, `slug` ограничивает 1 записью, отчёт «dry run» | dry-run/--slug |
| report_shows_missing_key_notes | отчёт показывает «⚠ TMDB_API_KEY не задан» | — |

## Тестовые данные
- **Фикстуры**: нет; хелпер `insert(pool, kind, slug, cover, metadata)` пишет строку в `entities`, `media(pool, slug)` читает `(cover_url, metadata.trailers)`.
- **Мок** `FakeFinder` (трейт поиска/проверки медиа без сети): `cover`, `youtube_trailer`, `rutube_trailer`, `image_alive`, `video_alive` → `Liveness` alive/dead/unknown, режимы nothing_found.
- Данные: `movie "empty"` с `{runtime_min:155}` (не должен потеряться), фильм с ручными трейлерами `{trailers: manual}`, `book "novel"` `{pages:300}` (только обложка), `movie one/two` для `slug`/`dry_run`; трейлеры YouTube+Rutube с dead/unknown.
- Проверяется в БД: `cover_url` заменён/NULL, массив `metadata.trailers`, сохранность прочих ключей metadata; в отчёте строки «постер (мёртв)», «dry run», «⚠ TMDB_API_KEY не задан».

## Что ещё покрыть
- **P1** `fill_bumps_entities_updated_at` — после изменения `updated_at` растёт, без изменений — нет (Flat First, ISR фронта).
- **P1** `check_does_not_remove_on_unknown_network_error_for_all_kinds` — массовый сбой сети (всё unknown) не стирает медиа.
- **P1** `changes_trigger_reindex_or_event_after_commit` — изменения отражаются в поиске/событии Entity только после записи; при ошибке — ничего.
- **P2** `limit_restricts_number_of_processed` — `--limit N`.
- **P2** `game_and_series_kinds_handled` — виды кроме movie/book.
- **P2** `duplicate_trailer_urls_not_added_twice` — повтор fill с тем же URL.
- **P2** `invalid_metadata_trailers_shape_is_tolerated` — `trailers` не массив/null.
- **P3** `report_counts_match_changes` — числа в отчёте = реальным изменениям.
- **Нагрузочные сценарии**: прогон `media check` по 50k сущностям с FakeFinder задержкой 100 мс — длительность, параллелизм проверок ≤ N, память < 300 МБ, нагрузка на PG (без долгих блокировок `entities`).

## Оценка
- **Нужен ли**: да — прод-cron ежедневно меняет данные, ошибки здесь портят каталог. `report_shows_missing_key_notes` — мелкий, мог бы быть unit-тестом в crate.
- **Дыры**: `limit` не проверен; не проверено обновление `entities.updated_at` (правило Flat First) и публикация событий/переиндексации после изменения; виды кроме movie/book/game.
- **Нагрузка**: не HTTP; актуальна только длительность прогона по всему каталогу.
