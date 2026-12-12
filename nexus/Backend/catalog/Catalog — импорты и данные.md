---
tags: [nexus, backend, catalog, import, data]
updated: 2026-12-05
source: .docs/backend/catalog.md (<seed>, «Книги из LibGen», «Cassandra», «Игры», «Полные данные TMDB», «nexus media», <tables>)
---

# Catalog — импорты и данные

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · Таблицы: [[Catalog — таблицы]] · Поиск: [[Catalog — поиск (Tantivy)]]

> [!warning] После любого импорта мимо API
> Данные, залитые скриптом прямо в PG, в поиск сами не попадают: `scripts/index-entities.sh slug1 slug2` (→ `POST /admin/search/entities`) или полная перестройка `scripts/reindex-search.sh` / кнопка в админке (нужен `DEV_LOGIN=true`).

## Сиды
- Мини-дамп `seeds/catalog.sql` **удалён** 2026-10-14. `make seed` грузит только пользователей (`seeds/dev.sql`), плюс `tags.description` шести жанрам (`UPDATE ... WHERE description IS NULL`).
- Тестам данные дают фикстуры `app/tests/fixtures/catalog.sql`.
- Картины: `scripts/seed_painting_fragments.py` ← `seeds/paintings/*.json` (анализ, IIIF, фрагменты).

## Фильмы: TMDB + Wikidata (основной путь)
Скрипты в `scripts/catalog-import/`, кэш `~/.cache/nexus-catalog-import/` (вне репо — иначе `cargo-watch` перезапускал бы приложение).

1. `fetch_tmdb.py` — все фильмы ежедневного дампа (~1,19 млн, без `video`), `GET /3/movie/{id}?append_to_response=credits&language=ru-RU`, 40 rps → `tmdb/movies.jsonl` (~8 ч, продолжаемо).
2. `import_wikidata.py --stage download|wiki` — кэш Wikidata (QLever) и Википедии; люди с TMDB id (P4985).
3. `merge.py` — слияние в БД: один фильм = одна строка; связки в схеме `catalog_import` (`movies`, `people`: `entity_id/person_id ↔ tmdb_id ↔ qid`). P4947 — TMDB id фильма. slug занят → `-t<tmdb_id>` / `-q<qid>`. `--archive-ids FILE` (из `nexus archive ids`).

Дополнительно:
- `tmdb_full.py` — полные данные TMDB для горячего слоя (TMDB — источник правды: перезаписывает поля, титры заменяются целиком: director, writer, producer, composer, cinematographer, editor, актёры); сырой ответ не хранится.
- `import_tmdb.py` (дамп + `popularity > 15`, ≤50 000, 32 воркера) и `import_wikidata.py` (100 000 фильмов, 6 SPARQL к QLever) — ранние пути.
- `series_tmdb.py`, `series_seasons_tmdb.py` — сериалы, сезоны и серии (`metadata.episodes`).
- `images_tmdb.py` — картинки по кастам.
- `paintings_wikidata.py` — картины, исходники и IIIF.
- `awards_wikidata.py` (P166/P1411 через QLever → `metadata.awards`) → `awards_build.py` (в таблицы `award_*`; `CURATED`, `ALIASES`, `SKIP`, `--min-records 10`) → `awards_ceremonies.py` (полные церемонии от премии, номинации людей) → `awards_logos.py` (P154/P2910/P18 с Commons).

### Рейтинги и активные
- «Обновить рейтинги» (`POST /admin/tmdb/stats/stream`): дампы TMDB (`TMDB_EXPORTS_URL`, popularity) и IMDb (`IMDB_DATASETS_URL`, `title.ratings`) → `entity_stats`, пересчёт балла, перестройка.
- «Пересобрать активные» (`/admin/tmdb/active/stream?count=80000`): вышедшие по баллу + «Скоро премьера».

## Книги
### LibGen — `nexus books import`
`--dump FILE.sql[.gz] [--table updated|fiction] [--batch-size 2000] [--limit N]`. Потоковый разбор MySQL-дампа (`books::dump::Statements`), отбор русских (`Language` ru/rus/Russian/Русский), md5 32 hex. Книга — `entities (kind=book)`: `release_date` = 1 января года, `cover_url` = `https://libgen.is/covers/…`, `metadata.libgen {work, files}` (файлы одного произведения — одна книга, до 200 файлов). Авторы — `people` + `entity_credits (author)`, сопоставление по `people_name_key_idx`. Своих таблиц нет (`20261026100000_books_libgen.sql` — только индексы). Файлы книг не хранятся.

### Cassandra — `nexus books cassandra DIR`
С 2026-11-17. Библиотека настольного приложения Cassandra: `metadata/*.jsonl` + `covers/` (AVIF). Пишет `title`, `description` (≤20 000), год, обложку с размерами, `metadata` (isbn, publisher, series, language, keywords, written, words, `file {archive, path, size}`), `external_ids.cassandra` (`entities_external_cassandra_uq`). Slug: `название` → `название-фамилия` → `название-<fnv1a32>`. Люди: авторы (≤10) и переводчики (`translator`, ≤5); жанры FB2 → теги (`books/genres.rs`). Миграция `20261208100000_catalog_books_cassandra.sql` — только индексы.

### Читалка (2026-11-22)
`GET /books/{slug}/epub`: файл из архива `<от>-<до>.arx` (Jubako, zstd) в `BOOKS_ARCHIVES_DIR` через крейт `libarx` 0.4.2; кэш извлечённых EPUB в `BOOKS_EPUB_CACHE_DIR` с вытеснением по mtime при превышении `BOOKS_EPUB_CACHE_MB` (2048). Доступ: `metadata.public_read` или роли `vip`/`admin`.

### Ручной порядок — `nexus books ranks FILE`
Строки `Название — Автор1, Автор2`, место = номер строки (1..65 535). Нормализация названий (`normalize_key`, варианты «А, или Б», без скобок, том после двоеточия) и авторов. Пишет `catalog_manual_ranks`; то же — `PUT /admin/books/ranks`.

### Чистка книг ИИ — `books_llm.py`
Скрипт админки `books-llm` (`catalog::scripts::SCRIPTS`, запуск `/admin/scripts/books-llm/run`, Python — `SCRIPTS_PYTHON`). v2: 53 030 книг записано 2026-11-18. Провайдер — `catalog_ai_providers` (effort low). Отчёт — `cache/books_llm/apply_report.txt`, прогресс — `progress.json`.

## Теги
- **Кураторские теги** (`scripts/catalog-import/tags_llm.py`, 2026-11-15): 70 тегов из миграции; `export --dir cache/tags_llm --offset N --limit M --chunk 100` → разметка Claude/Haiku → `apply [--apply] [--replace]`. 0–3 тега на тайтл, теги вне списка отбрасываются. Топ-10 000 по `tmdb_votes`: 4760 связей. Дальше — `--offset 10000`.
- **Компактный формат и «Аниме»** (2026-11-29): номер `n` вместо UUID, ответ `{"n","t","g","a","x"}`; жанр `anime` по `is_anime` и миграцией для японских анимационных фильмов.

## Игры
- **Steam** (`scripts/games-import/steam_games.py`): SteamSpy + Store appdetails. Не работает в корпоративной сети (CDN Steam → 403).
- **Wikidata** (`scripts/games-import/wikidata_games.py`, 2026-11-03, основной): SPARQL `P31 Q7889` со статьёй в en-Википедии, отбор по Pageviews ru+en за 2 месяца, `--limit 100`; данные `wbgetentities`. 100 игр записано.

## Медиа — `nexus media`
`make media` (fill), `make media MODE=check` (проверка, замена мёртвых), `--dry-run --slug`. Прод — cron раз в сутки `nexus media check`.

| Тип | Постер | Трейлер | Запасной |
|---|---|---|---|
| movie, series | TMDB: русский → английский → без текста | TMDB official YouTube | Rutube (`media/pick.rs`) |
| game | IGDB `t_cover_big_2x` | IGDB | Rutube |

## Расхождения и уточнения
- Исходник для `import_tmdb.py`/`import_wikidata.py` пишет «затем reindex — Meilisearch о новых строках не знает»; правильно — Tantivy-индекс `catalog` (тот же `scripts/reindex-search.sh`).
- Раздел «Горячий слой» исходника утверждает, что сериалов, книг и игр на dev нет (2026-10-14) — устарело: позднее залиты сериалы с сезонами, книги LibGen/Cassandra, игры Wikidata, картины.
- Параметры книжного индекса `BOOKS_INDEX_DIR` в разделе «Книжный поиск на Tantivy» исходника устарели: с 2026-11-25 книги в общем индексе `catalog`.
