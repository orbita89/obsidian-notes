---
tags: [nexus, backend, catalog, search, tantivy]
updated: 2026-12-05
source: .docs/backend/catalog.md («Единый индекс каталога», <tables> catalog_rank_kinds), modules/catalog/src/index/, .docs/backend/tantivy-roadmap.md
---

# Catalog — поиск (Tantivy)

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · API: [[Catalog — API#Поиск (Tantivy)]] · Архив: [[Catalog — архив и публикация]]

> [!important] Текущее состояние
> Весь поиск — **Tantivy 0.26**, единый индекс `catalog` в `<SEARCH_INDEX_DIR>/catalog` (с 2026-11-25; заменил `works.v*`, `people.v*` и книжный `BOOKS_INDEX_DIR`). Meilisearch и Redis в коде отсутствуют. Без `SEARCH_INDEX_DIR` поиск отвечает 503. Отдельно живут индекс коллекций (`collections.v*`, модуль `social`) и холодный архив (`ARCHIVE_DIR`).

Источник правды — PostgreSQL, индекс производный. Карточки `/entities/{slug}` и `/people/{slug}` читаются из БД; **ни один публичный эндпоинт поиска не ходит в БД** (с 2026-11-26).

## Два слоя

```mermaid
flowchart TB
  Q[GET /search] --> T{есть текст?}
  T -- нет --> B[Слой Б: фасеты RoaringBitmap<br/>+ готовые порядки]
  T -- да --> A[Слой А: Tantivy<br/>OrdHits отсекает по фильтру слоя Б]
  A --> R[rank_hits: уровни + BM25 + популярность]
  B --> C[card из doc store]
  R --> C
  C --> Resp[Page EntitySummary]
```

### Слой А — Tantivy (диск, mmap)
Схема **`catalog-5`** (`index/schema.rs: SCHEMA_VERSION`; файл версии в каталоге; смена версии пересоздаёт индекс пустым).

| Поле | Тип | Что |
|---|---|---|
| `kind` | STRING | `book/movie/series/game/painting/person` |
| `ord` | u64 INDEXED+FAST | плотный номер (`catalog_entity_ords`); у людей бит `PERSON_FLAG = 1<<32` |
| `title` | RU_STEM, freqs+positions | название + оригинальное + синонимы (у людей — имена) |
| `title_key` | bytes | 8-байтный FNV-1a хеш `normalize_key` названия (раньше строка, словарь ~53 МБ) |
| `people` | RU_RAW | авторы книг, режиссёры и первые `TOP_CREDITS = 6` по титрам |
| `extra` | RU_RAW | серия книги, студии, «известен по…» |
| `facet` | STRING | термы с большим числом значений: `person:<slug>`, `role:<роль>:<slug>`, `studio:<ключ>`, `studio_slug:<slug>`, `publisher:<ключ>`, `museum:<ключ>`, `award:<slug>`, `award:<slug>:<год>`, `slug:<slug>` |
| `card` | STORED | готовый `EntitySummary`/`PersonHit` в JSON — выдача без БД |

Doc store: Zstd уровня 3, блок 64 КиБ. Удаление/обновление — `delete_term` по `ord`. Писатель живёт только на время записи (`WRITER_BUDGET`).

### Слой Б — RAM / mmap
`EntitySidecar` и `PeopleSidecar` за `ArcSwap` (подмена без блокировок).
- **Фасеты-битовые карты** (`RoaringBitmap`) с малым числом значений: вид, вид текста (`form`), тег, страна, язык, год (`BTreeMap`), `awardyear`, `awarded`, «есть обложка».
- **Файл колонок** `sidecar-entities.cols` (`index::columns`): `SortMeta`, `release_day`, `base_rank` и **8 порядков** — `recommended`, `new`, `title`, `popular`, `rating`, `trending`, `top_rated`, `awarded`; читается через mmap (`OwnedBytes` + `bytemuck`), в куче нет. `sidecar-people.cols` — известность, порядки по известности и имени.
- `sidecar-entities.bin` (формат `NXCATE03`) — фасеты и таблицы подсказок (`HintTable`); `sidecar-people.bin` (`NXCATP02`).
- `sidecar-refs.cols` (`index::refs`) — справочник студий и тегов для подсказок (slug, логотип, название), двоичный поиск через mmap.
- Скрытые на проде: битовая карта `CatalogIndex::hidden` (`sync::refresh_hidden` — «номера в индексе минус видимые в БД»).

## Запрос и релевантность
`index::Query`: текст, `kinds`, `tags`, `countries`, годы, `studio`, `studio_slug`, `publisher`, `museum`, `award`, `award_year`, `awarded`, `person`+`role`, `exclude_ords`, `has_cover`, `language`, `forms`; `Sort` — 10 сортировок `SearchSort`.

- Слова через И, поля слова через ИЛИ, стеммер; префикс последнего слова по словарю `title`.
- **Опечатки:** только если строгий запрос пуст — сначала `QueryBuilder::corrected` (слова от 4 букв → самое частое слово на расстоянии 1, автомат Левенштейна), затем `FuzzyTermQuery`.
- Запрос короче 3 символов не ищется только для `kinds == [book]`.
- **Работы** (`EntitySidecar::rank_hits`): уровни — точное название → сильное совпадение с ручным местом → совпало в названии → прочее (люди/серия). Внутри уровня: `(1 − w)·√(оценка/лучшая) + w·(балл/лучший балл вида)`, `w = search_popularity` вида.
- **Люди:** `(1 − w)·√(оценка/лучшая) + w·ln(1+fame)/ln(1+max fame)`.
- Общая выдача без `kind` чередует «2 работы — книга».
- Сортировки: без `sort` — релевантность; `recommended`/`trending`/`top_rated`; `new` (только вышедшие), `soon` (будущие), `title` (ведущие знаки пропускаются), `popular`, `rating`, `awarded`, `random` (случайное окно).
- Кэши: ответов 128, рядов 128 (ряды > 4096 не кэшируются), людей 64; ключ — поколение (отпечаток индекса + слой Б) + запрос.

**Скорость** (1 сегмент, 2 млн документов, release): обычный запрос 1,5–6 мс, с опечаткой 9–17 мс. Нагрузка `pnpm search:load` 8 потоков: 118 запр/с, p50 45 мс, p99 356 мс. RSS после старта 161 МБ (куча 73 МБ) на 750 тыс. сущностей и 1,2 млн людей.

## Баллы сортировки
- **Фильмы (`catalog_ranking`)**: `score = wq·q + wp·p + wr·r`; `q` — байесовский IMDb `(v·r + m·C)/(v+m)` (шкала 5→0…9→1), `p = ln(1+pop)/ln(1+p99)`, `r = 0.5^(возраст/half_life)`. Только вышедшие с `imdb_votes ≥ min_votes`.
- **Все виды (`catalog_rank_kinds`, `rank_kinds::recompute_kind`)**: `wq·q + wp·p + wr·r + ws·s + wc·c`; `q` — IMDb или оценки сайта, `p` — популярность (у книг — плодовитость автора), `s` — число оценок сайта, `c` — обложка 0.6 + описание 0.4. Пишется в `entity_stats.quality/rank_score`. Сохранение вида обновляет слой Б без Tantivy (`apply_scores`).

## Синхронизация и перестройка
`index/sync.rs`:
- `rebuild(state, Target, report, force)` — `Target::All | Kinds([..]) | People`; `delete_term(kind)` + запись + **один `commit`** (поколений `*.v<ms>` у `catalog` нет). Гард `SEARCH_REINDEX_MIN_PERCENT` (80 прод, 0 dev) срабатывает до коммита → `rollback`, `BuildError::TooSmall`. Правки во время перестройки — в журнал и повтор.
- `update(entity_ids)` / `update_people` — документ переписывается только при смене `text_hash`; скрытые и удалённые удаляются сразу; слой Б догоняет фоновая задача не чаще 5 мин (`SIDECAR_MIN_INTERVAL`) и раз в сутки.
- `apply_ranks` — ручные места (опрос `RANKS_POLL`).
- **Автоматической перестройки при старте нет**: пустой индекс → `warn`, поиск пуст.
- Блокировки — память процесса (`catalog:reindex-lock`, `catalog:reindex-running`).

Запуск: кнопка админки, `POST /admin/search/reindex[/stream]`, CLI `nexus search rebuild [book|film|series|game|painting|people|all] [--force]`, `nexus search merge|explain|bench|memory`, `nexus books index|sidecar`.

### Прод: только чтение
`SEARCH_INDEX_READONLY=1` — без перестроек, правок документов и `sidecar_loop` (вместо него `hidden_loop`). Индекс собирается локально по дампу прод-базы и выкладывается `scripts/search-publish.sh pack|push|rollback` (слияние в один сегмент). Новые записи появляются со следующей выкладкой, скрытые вычитаются сразу; люди не вычитаются.

### Память и потоки
mimalloc (`MIMALLOC_PURGE_DELAY=0` на проде), `NEXUS_BLOCKING_THREADS` (8, прод 4), `work_mem` 64 МБ для пересчёта баллов (`/dev/shm` контейнера — 64 МБ).

## Хронология
| Дата | Что |
|---|---|
| до 2026-10 | Meilisearch (индексы `entities`, `people`, swap-indexes), кэш карточек L1/L2(Redis)/L3 |
| 2026-10-08 | Карточки из PG без кэша, статика через ISR |
| 2026-11-17 | Книги — отдельный Tantivy (`BOOKS_INDEX_DIR`) |
| 2026-11-18 | Книги: слой А + слой Б (RoaringBitmap) |
| 2026-11-25 | Единый индекс `catalog` (схема `catalog-1`), точка отката `d1fba8d` |
| 2026-11-26 | Redis убран; схемы `catalog-3…5`, поиск без PG, read-only прод |

## Ручные правки сортировок
С 2026-12-05 (`index/overrides.rs`): поверх формулы сущность можно **закрепить на месте** или **исключить** из одной сортировки раздела.
- Хранятся в памяти `CatalogIndex` (не в файлах слоя Б): работают на проде, переживают пересборку; опрос БД раз в 60 с, после `PUT` — сразу.
- `CatalogIndex::sorted`: фильтр − исключённые − закреплённые → порядок формулы → закреплённые вставляются на строку `position`.
- Место = строка **видимой** выдачи: с фильтром (тег, год) — строка отфильтрованного списка, если сущность подходит.
- `total` уменьшается на исключённых. Поиск по тексту (релевантность) правки не трогают; у `new` закреплённая должна быть вышедшей.
- Книжные `catalog_manual_ranks` остаются базой «Рекомендуемых», правки — поверх.

## «Выбор редакции»
`sort=editorial` (2026-12-06): сущности с `entities.editorial_score` > 0 по баллу (равные — по `rank_score`). Порядок в памяти индекса (`Overrides::editorial`), поверх — места и исключения, как у других сортировок. Было: ручной список `catalog_editorial`.

## Люди: известность, вкладки, правки
- `fame = 1000 × Σ max(вес роли) × вес вида × pr^sharpness`, `pr` — доля оценённых работ вида с баллом не выше (без балла 0). Теперь известность дают и книги, игры, картины.
- Вкладки по видам — битовые карты в слое Б людей (`kind:<вид>` в снимке).
- Главная `/people` — чередование ролей по долям `mix_shares`; правки `all` поверх; вкладки — правки поверх порядка по известности.

## Расхождения и уточнения
- Исходник описывает разделы «Поиск», «Что лежит в индексе», «Поиск людей», «Перестройка поиска» в терминах Meilisearch (`swap-indexes`, `entities_v<ms>`, `totalHits`) — это история; здесь описан только текущий Tantivy.
- В исходнике единый индекс описан как «схема `catalog-1`… больше полей нет (нет `slug`…), slug → номер через `catalog_entity_ords JOIN entities`» и «форматы `NXCATE01`/`NXCATP01`»; код: `SCHEMA_VERSION = "catalog-5"`, магии `NXCATE03`/`NXCATP02`, slug — терм поля `facet` (`ords_of_slugs`).
- `index::Query` в исходнике содержит `only_ords` «работы человека из БД»; после 2026-11-26 фильтр `person` — термы `facet`, без БД.
- В `modules/catalog/src` остались каталоги `works/` и `people_idx/` (старые индексы), но они **не подключены** в `lib.rs` (нет `mod works`/`mod people_idx`) — мёртвый код. Файла `engine.rs` (маршрутизатор Meili↔Tantivy из карты кода исходника) нет.
- Doc-комментарий `search.rs` всё ещё говорит про индексы `works`/`people`/`books` с поколениями `<name>.v<ms>` — устарел.
