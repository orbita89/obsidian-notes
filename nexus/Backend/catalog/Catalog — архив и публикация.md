---
tags: [nexus, backend, catalog, archive, isr]
updated: 2026-12-05
source: .docs/backend/catalog.md («Холодный архив», «Возврат из архива», «Публикация правок», «Карточки»), modules/catalog/src/{archive,publish.rs}
---

# Catalog — архив и публикация

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · См. [[Catalog — поиск (Tantivy)]], [[Catalog — API#Холодный архив]]

## Публикация правок (`publish::run`)
После `tx.commit()` каждой админской записи (и `nexus media`, promote/demote архива) `publish::run` выполняет шаги по порядку:

1. **search** — затронутые сущности и люди переписываются в Tantivy-индекс `catalog` (`search::update_entities` → `index::sync::update`; люди — `people_search::update_index` → `index::sync::update_people`).
2. **isr** — `POST {ISR_URL}/_isr/revalidate`, `Authorization: Bearer {ISR_SECRET}`, тело `{"paths": [...]}` пачками по 100. Пути — старые и новые адреса сущностей (`/films|series|books|games/{slug}`, сезон — `/series/{series}/season-N` вместе со страницей сериала), людей, студий, тегов этих сущностей, премий и церемоний (`Touched::collect_awards`, снимок адресов «до» и «после»).

Ошибка шага запись не отменяет и следующий шаг не останавливает: индекс догонит перестройка, статику — следующая правка. Обычные эндпоинты вызывают `run` молча, `.../stream` — с потоком SSE (`jobs.rs`: `JobEvent`, `Reporter`).

> [!note] Карточки и кэш
> `GET /entities/{slug}` и `/people/{slug}` читают PostgreSQL без кэша: публичные страницы отдаёт статика фронтенда (SSG/ISR), сюда ходят пересборка и админка. Замер 2026-10-07 (`documents/benchmarks/catalog-cards.md`) мерил ещё старую схему L1 (память) → L2 (Redis) → L3 (Meilisearch): release в 2–2.7 раза быстрее dev, L1 всего на 0.13 мс дольше `/health`, потолок стенда ~3600 req/s из-за nginx без keep-alive. Схема с 2026-10-08 не используется, скрипт `scripts/bench/cards.sh` её не воспроизводит.

## Холодный архив
Двухуровневое хранение (с 2026-10-13, `modules/catalog/src/archive/`).

| Слой | Где | Что |
|---|---|---|
| Горячий | `entities` в PG | все фильмы с русским названием (`has_ru_locale`, `DEFAULT_RU = usize::MAX`) + 500 популярных без него (`DEFAULT_FOREIGN`); плюс `active_manual`, без TMDB, нужные пользователям (`InterestDirectory::entities_in_use`) |
| Холодный | Tantivy в `ARCHIVE_DIR` (mmap) | ~1,07 млн фильмов «скелетом» |

Не задан `ARCHIVE_DIR` — эндпоинты архива 503. Dev/prod — том `archivedata` в `/var/lib/nexus/archive`.

**Документ архива:** `id` (slug, STRING|STORED), `title`, `orig_title` (TEXT|STORED), `type`, `tmdb_id` (u64), `release_date`, `popularity` (f64 FAST), `cover_url` (STORED, TMDB `w780`), `manual` (убран админом — сборка не вернёт). Схема только растёт (новое поле — последним), старый индекс открывается `Index::open`; новую схему даёт `build --fresh`. Токенизатор `default` (без стемминга, «ё» ≠ «е»). Ранжирование: BM25 × `1 + ln(1+popularity)/10`. Сжатие — lz4. Писатель 50 МБ, один на каталог: второй получает `LockBusy` → 409.

### Конвейер (CLI)
Dev: `docker exec nexus-app cargo run -q -p nexus -- archive ...`; прод: `nexus archive ...`.
1. `nexus archive dump FILE.tsv` — TSV из БД (фильмы с `external_ids ? 'tmdb'` без `active_manual`) + документы архива.
2. `nexus archive build` — Top-K в горячий слой, остальное в архив (документы `manual` не возвращаются), удаление из PG (с людьми без работ, кроме `people_in_use`); `--fresh` — пересоздать индекс.
3. `nexus archive ids [--manual]` — TMDB id архива (нужны `merge.py`).

### Возврат из архива открытием страницы
Решение 2026-10-15: открыли архивный фильм — ему место на сайте. Фронтенд показывает `GET /archive/entities/{slug}` и шлёт `POST /archive/entities/{slug}/restore`:

```mermaid
sequenceDiagram
  participant F as Фронтенд
  participant C as catalog
  participant T as TMDB API
  participant DB as PostgreSQL
  F->>C: POST /archive/entities/{slug}/restore
  C->>C: IN_FLIGHT (один slug по очереди), лимит governor
  alt уже на сайте
    C-->>F: 200 EntityDetail
  else в архиве
    C->>T: GET /movie/{id}?language=ru-RU&append_to_response=credits,...
    C->>DB: enrich::insert_film (фильм, статистика, жанры, люди, титры, студии)
    C->>C: publish::run (поиск + ISR), удалить из архива
    C-->>F: 201 EntityDetail
  end
```

Ошибки: неверный slug/нет в архиве — 404; не фильм или без TMDB id — 409 `not_restorable`; `manual` — 409 `kept_in_archive`; нет `TMDB_API_KEY` или `ARCHIVE_RESTORE_PER_HOUR = 0` — 503 `restore_unavailable`; лимит (300/ч по умолчанию) — 429 с `Retry-After`.

Админские `promote/{slug}` (с TMDB или «скелетом») и `demote` (1–100 slug'ов; причины пропуска `not_found`, `no_tmdb`, `in_use`) идут через `publish::run`, поэтому добавляют/убирают документ в `catalog`.

## Расхождения и уточнения
- В исходнике горячий слой описан как «полные карточки, сайт, Meilisearch» и шаг публикации «search — документы в Meilisearch, во время перестройки — и в теневой индекс»; теперь это Tantivy `catalog`, теневых индексов нет (перестройка — один commit).
- Описание «Карточки» в исходнике говорит «без кэша и без Meilisearch» — верно, но Meilisearch нет вообще; бенчмарк карточек — исторический.
- Цифры горячего слоя (121 871 фильм на 2026-10-14) устарели после заливки сериалов, книг (53 тыс.+ через LLM-чистку), игр и картин; актуальное — `GET /admin/search/indexes` (`db_docs`).
