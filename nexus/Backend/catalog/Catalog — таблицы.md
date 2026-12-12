---
tags: [nexus, backend, catalog, database]
updated: 2026-12-05
source: .docs/backend/catalog.md <tables>, migrations/*.sql
---

# Catalog — таблицы

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · См. также [[Catalog — API]], [[Catalog — поиск (Tantivy)]]

> [!note] Соглашения
> PK `uuid DEFAULT uuidv7()`; `created_at`/`updated_at timestamptz`, `updated_at` — триггер `set_updated_at()`; `ON DELETE CASCADE`; в URL — slug. Миграции в `migrations/*.sql` применяются при старте, применённый файл не редактируется. Ground truth — миграции.

## ER-диаграмма

```mermaid
erDiagram
  entities ||--o{ entities : "parent_id (сезон→сериал)"
  entities ||--o{ entity_fragments : ""
  entities ||--o{ entity_tags : ""
  tags ||--o{ entity_tags : ""
  tags ||--o{ tag_kind_counts : ""
  entities ||--o{ entity_credits : ""
  people ||--o{ entity_credits : ""
  entities ||--o{ entity_relations : "from_id / to_id"
  entities ||--o| entity_stats : ""
  entities ||--o| entity_ratings : ""
  entities ||--o| catalog_entity_ords : ""
  entities ||--o| catalog_manual_ranks : ""
  people ||--o| catalog_person_ords : ""
  people ||--o| person_stats : ""
  people ||--o| person_credit_counts : ""
  people ||--o| catalog_import_people : ""
  awards ||--o{ award_editions : ""
  awards ||--o{ award_categories : ""
  award_editions ||--o{ award_nominations : ""
  award_categories ||--o{ award_nominations : "RESTRICT"
  entities ||--o{ award_nominations : ""
  people ||--o{ award_nominations : ""
  ai_threads ||--o{ ai_messages : ""
  entities ||--o{ ai_threads : ""
  people ||--o{ ai_threads : ""
  tags ||--o{ ai_threads : ""
  studios ||--o{ ai_threads : ""
```

Без связей: `studios` (связь с фильмами — по названию в `metadata.studios`), `banners`, `catalog_ranking`, `catalog_rank_kinds`, `catalog_ai_providers`, `ai_prompts`.

---

## entities
Главная таблица проекта — одна строка = одно произведение любого типа.

| Колонка | Тип | Ограничения | Описание |
|---|---|---|---|
| `id` | uuid | PK | |
| `kind` | `entity_kind` | NOT NULL | `movie`, `series`, `season`, `book`, `game`, `painting` |
| `slug` | text | NOT NULL, UNIQUE | `dune-2021` |
| `title` | text | NOT NULL | Локализованное название |
| `original_title` | text | | |
| `description` | text | | |
| `release_date` | date | | Дата выхода / публикации |
| `cover_url` | text | | `http(s)://` |
| `cover_width`, `cover_height` | int | > 0 | Размер обложки — точный `aspect-ratio` до загрузки |
| `metadata` | jsonb | NOT NULL, `{}` | Поля по типу (ниже) |
| `parent_id` | uuid | → `entities(id)` CASCADE | Сериал сезона; у прочих NULL (миграция `20261201100000_catalog_seasons.sql`) |
| `external_ids` | jsonb | NOT NULL, `{}` | `{"tmdb": 550}`; UNIQUE-индексы `entities_external_tmdb_uq`, `entities_external_cassandra_uq` |
| `active` | boolean | NOT NULL, true | Видна на сайте (`20261016100000_entity_active.sql`) |
| `active_manual` | boolean | NOT NULL, false | `active` переключал админ — «Пересобрать активные» не трогает |
| `created_at`, `updated_at` | timestamptz | NOT NULL | триггер |

**Индексы:** по `kind`; по `release_date`; частичный `(release_date DESC NULLS LAST, title, id) WHERE active`; `entities_metadata_gin` — GIN `((metadata - 'episodes') jsonb_path_ops)` (выражение! запросы с `@>` тоже должны идти по `metadata - 'episodes'`); триграммный GIN по `title` (только админский `?q=`); книжные индексы `entities_libgen_md5_idx` (GIN по `$.libgen.files[*].md5` WHERE `kind='book'`), `entities_libgen_work_idx` (`metadata #>> '{libgen,work}'`).

**Видимость** (`VISIBLE`, `models.rs`): `active` и для фильмов TMDB (`external_ids ? 'tmdb'`) — `released` или `soon`, либо `active_manual`. Используется списками, карточкой (404), похожими, связанными, фильмографиями, справочником для `social`, индексацией. Счётчики тегов и людей считают просто `active`.

### metadata по типам
Проверяет `metadata.rs`: всё необязательно, чужие/неизвестные поля → 400; строки обрезаются, пустое отбрасывается, дубли в списках убираются.

| kind | Поля |
|---|---|
| `movie` | `runtime_min` 1–10000; `countries` ISO-3166 alpha-2 (верхний регистр); `age_rating` ≤16; `trailers` до 5 `{provider: youtube(11 симв.)\|rutube(32 hex), id}`; `popularity`/`vote_count` — устарели, принимаются и отбрасываются |
| `series` | `seasons` 1–10000; `episodes` 1–100000; `status` `ongoing\|ended\|canceled`; `countries`; `trailers` |
| `season` | **`number` 0–10000 — единственное обязательное поле** (0 — спецвыпуски); `episode_count`; `status`; `finale_date`; `episodes` (массив серий, ниже) |
| `book` | `isbn` (10/13 с контрольной цифрой, без дефисов); `pages`; `publisher` ≤200; `libgen` `{work, files:[{md5, extension, id}]}` (до 200 файлов); `series`, `series_number`; `language`, `original_language`; `keywords` ≤50×100; `written`; `words`; `file` `{archive, path, size}` (Cassandra); `public_read` (читалка) |
| `game` | `platforms` ≤30×50; `developer`, `publisher` ≤200; `trailers` |
| `painting` | `image_url` (исходник для зума, ≤2048); `image_width`/`image_height` — только вдвоём и с `image_url`; `iiif_base`; `analysis` `{text ≤10000, points[]}`; `technique`, `museum`, `city` ≤200; `height_cm`, `width_cm` 0.1–10000 |
| `movie`, `series` | `studios` ≤20×120 |
| все | `awards` ≤50 (плоские строчки для блока «Производство и факты»; раздел «Награды» — из таблиц `award_*`); `trivia` ≤30×1000 |

Новый тип: `ALTER TYPE entity_kind ADD VALUE`, вариант `EntityKind` в `models.rs`, ветка в `metadata.rs`.

### metadata.episodes — серии сезона
Таблица `episodes` удалена (`20261203100000_catalog_episodes_to_metadata.sql` — перенос, `20261204100000_catalog_drop_episodes.sql` — дроп): 1,26 млн строк на 9 тыс. сериалов, на полном TMDB было бы ~150 млн. Массив отсортирован по `number`, пустые поля не хранятся.

| Поле | Ограничения |
|---|---|
| `id` uuid | переживает перезапись (ищется по `number`) |
| `number` | 0–10000, уникален в сезоне (повтор → 400) |
| `title`, `original_title` | ≤300 |
| `overview` | ≤2000 |
| `air_date` | date |
| `runtime_minutes` | 1–10000 |
| `still_url`, `still_width`, `still_height` | кадр 16:9; размеры только вдвоём и с URL |
| `created_at`, `updated_at` | `updated_at` меняется только у изменившихся |

`ENTITY_COLUMNS_LEAN` выбирает `(metadata - 'episodes')`, чтобы серии не раздували выборки. `PATCH /admin/entities/{id}` без ключа `episodes` сохраняет прежний массив.

## entity_fragments
Фрагменты полотна (`20261202100000_catalog_entity_fragments.sql`), только `kind = painting` (проверяет код), до 20 на картину.

| Колонка | Тип | Описание |
|---|---|---|
| `id` | uuid PK | |
| `entity_id` | uuid → entities CASCADE | |
| `title` | text NOT NULL | API ≤120 |
| `description` | text | API ≤600 |
| `crop_x`, `crop_y` | float8 0–1 | доли исходника |
| `crop_width`, `crop_height` | float8 (0;1] | CHECK `entity_fragments_crop_inside`: `x+w ≤ 1`, `y+h ≤ 1` |
| `position` | int, 0 | порядок рассказа |
| `created_at`, `updated_at` | | триггер `entity_fragments_set_updated_at` |

Индекс `entity_fragments_entity_idx (entity_id, position, id)`. Данные — `scripts/seed_painting_fragments.py` из `seeds/paintings/*.json`.

## tags
| Колонка | Тип | Описание |
|---|---|---|
| `id` | uuid PK | |
| `slug` | text UNIQUE | `sci-fi` |
| `name` | text NOT NULL | |
| `kind` | text, `tag` | `genre` / `tag` |
| `entities_count` | int, 0 | активных сущностей; триггеры |
| `description` | text | ≤20 000, руками через админку |

Миграциями заведены 70 кураторских тегов (`20261207100000_catalog_curated_tags.sql`) и жанр «Аниме» (`20261226100000_catalog_anime_genre.sql`, `20261227100000_catalog_anime_from_japan.sql` — всем `movie` из Японии с жанром «Анимация»).

## tag_kind_counts
Разбивка счётчика тега по типу работы (`by_kind` в API). PK (`tag_id` → tags CASCADE, `kind`), `entities_count`. Частичный индекс `(kind, tag_id) WHERE entities_count > 0`. Миграция `20261128100000_catalog_tag_kinds.sql`.

**Триггеры счётчиков:** `entity_tags_count()` — построчно ±1; `entities_active_changed()` — операторный (transition tables `old_rows`/`new_rows`) пересчёт на весь `UPDATE entities` при смене `active`; `entities_active_counts()` — `BEFORE DELETE` активной сущности.

## entity_tags
M2M `entities` ↔ `tags`: PK (`entity_id`, `tag_id`), обе FK CASCADE; индекс по `tag_id`. Наследие, не мигрируется (см. [[Catalog — роадмап]]).

## people
| Колонка | Тип | Описание |
|---|---|---|
| `id` | uuid PK | |
| `slug` | text UNIQUE | `denis-villeneuve` |
| `full_name` | text NOT NULL | |
| `original_name` | text | латиницей, для поиска «brad pitt» |
| `birth_date` | date | |
| `photo_url` | text | всегда = `photos[1]` |
| `photos` | text[] NOT NULL `'{}'` | галерея, ≤20 https (`20261206100000_catalog_people_photos.sql`) |
| `bio` | text | |
| `created_at`, `updated_at` | | триггер |

Индексы: триграммный GIN по `full_name`; `(full_name, id)`; `people_name_key_idx` по `replace(lower(full_name),'ё','е')` (сопоставление авторов книг).

## entity_credits
| Колонка | Тип | Описание |
|---|---|---|
| `id` | uuid PK | |
| `entity_id` | → entities CASCADE | |
| `person_id` | → people CASCADE | |
| `role` | text NOT NULL | `actor`, `voice_actor`, `director`, `writer`, `author`, `translator`, `composer`, `producer`, `cinematographer`, `editor`, `creator`… (`a-z_`) |
| `character_name` | text | |
| `position` | int, 0 | порядок титров |

`UNIQUE NULLS NOT DISTINCT (entity_id, person_id, role, character_name)` (`20261006120000_entity_credits_unique_nulls.sql`). Индексы `(entity_id, position)`, `person_id`.

## entity_relations
Сиквелы и ремейки (`20261015100000_entity_relations.sql`). PK (`from_id`, `to_id`, `kind`), `kind` ∈ `sequel`/`remake`, `position`, `created_at`. Хранится одно направление: приквел = обратное чтение `sequel`. CHECK против связи с собой; пара одного вида в одну сторону — проверяет код. Индекс по `to_id`.

## entity_stats
Статистика и балл (`20261018100000_entity_stats.sql`). Узкая таблица, чтобы пересчёт балла не перестраивал GIN по `metadata`.

| Колонка | Описание |
|---|---|
| `entity_id` PK → entities CASCADE | |
| `imdb_id` | `tt…`, индекс |
| `tmdb_popularity` | «смотрят сейчас» (ежедневный дамп) |
| `tmdb_votes` | |
| `imdb_rating`, `imdb_votes` | IMDb `title.ratings` |
| `quality` | байесовский рейтинг (`top_rated`) |
| `rank_score` | балл «Рекомендуемые», индекс `DESC NULLS LAST` |
| `updated_at` | триггер |

## entity_ratings
Денормализованная сводка оценок сайта (`20261015130000_entity_ratings.sql`): `entity_id` PK, `average` (1–10 или NULL), `count` bigint, `updated_at`. Пишет **`social`** через трейт `EntityRatings` (`set` после каждой рецензии, `replace_all` при старте). Индексы `count DESC`; `(average DESC NULLS LAST, count DESC)`.

## catalog_ranking
Одна строка (`id = true`): `weight_quality` 0.5, `weight_popularity` 0.3, `weight_recency` 0.2, `trust_votes` 5000, `half_life_years` 4, `min_votes` 1000, `soon_days` 30, `updated_at`, `updated_by`.

## catalog_rank_kinds
Строка на вид (`movie`, `series`, `book`, `game`, `painting`, `person`), миграция `20261218100000_catalog_rank_kinds.sql`: `weight_quality`, `weight_popularity`, `weight_recency`, `weight_site`, `weight_complete` (0–10), `search_popularity` (0–1), `trust_votes`, `half_life_years`, `min_votes`, `updated_at`, `updated_by`. Формула — [[Catalog — поиск (Tantivy)#Баллы сортировки]].

## person_stats
`person_id` PK, `fame` double (Σ «вес роли × tmdb_votes» по активным работам), `known_for`, `updated_at`; индекс `(fame DESC, person_id)`. Миграция `20261021100000_person_stats.sql`. Веса: режиссёр и актёры 1–3 — 1; актёры 4–10 — 0.4; прочие актёры — 0.1; `writer`, `composer` — 0.3; прочие — 0.15; за фильм — максимальный вес.

## person_credit_counts
`person_id` PK, `credits`, `active_credits`. Частичный индекс `person_credit_counts_hidden WHERE active_credits = 0 AND credits > 0`. Триггеры `entity_credits_count`, `entities_active_counts`. Миграция `20261016100000_entity_active.sql`.

## catalog_import.people
Схема `catalog_import` (импорт `merge.py`): `person_id` PK → people CASCADE, `tmdb_id` UNIQUE, `qid` UNIQUE, `created`, `written` (`20261023100000_catalog_import_people.sql`). Возврат из архива находит по ней людей TMDB. `catalog_import.movies` создаёт сам скрипт; приложение его не читает.

## studios
`20261024100000_studios.sql`.

| Колонка | Описание |
|---|---|
| `id` uuid PK | |
| `slug` UNIQUE | транслит; занят — `-<tmdb_id>`, затем `-2`…; пустой — `studio-<tmdb_id>` |
| `name` UNIQUE | как в `metadata.studios` |
| `tmdb_id` UNIQUE | |
| `logo_url`, `origin_country` | |
| `headquarters`, `homepage`, `description` | из TMDB `GET /3/company/{id}` при первом открытии |
| `parent_tmdb_id` | материнская компания |
| `details_fetched_at` | NULL — спросить TMDB |
| `created_at`, `updated_at` | |

~74 615 строк на dev (2026-11-12).

## awards, award_editions, award_categories, award_nominations
`20261123100000_catalog_awards_model.sql` (прежний справочник `awards` из `20261122100000_catalog_awards.sql` удалён).

- **awards:** `id`, `slug` UNIQUE, `title`, `full_title`, `kinds text[]` ⊆ `movie|series|book|game`, `country`, `description`, `logo_url`, `site_url`, `founded` 1800–2100, `position`, timestamps.
- **award_editions:** `id`, `award_id` CASCADE, `year` 1880–2100 UNIQUE с `award_id`, `season_year`, `number` > 0, `held_on`, `place`, `cover_url`.
- **award_categories:** `id`, `award_id` CASCADE, `slug` UNIQUE с `award_id`, `title`, `position`.
- **award_nominations:** `id`, `edition_id` CASCADE, `category_id` **RESTRICT**, `entity_id` CASCADE NULL, `person_id` CASCADE NULL, `name`, `role`, `title_override`, `won`, `position`. CHECK: хотя бы одно из `entity_id`, `person_id`, `name`.

Индексы: `(position DESC, title)` и GIN по `kinds`; `(award_id, year DESC)`; `(edition_id, category_id, position)`; частичные по `entity_id`, `person_id`; по `category_id`. Dev: 106 премий, 2356 церемоний, 17 341 номинация.

## banners
v1 `20261101200000_catalog_banners.sql`, v2 `20261102200000_catalog_banners_v2.sql`, `custom` — `20261104200000_catalog_banners_custom.sql`.

| Колонка | Заметки |
|---|---|
| `id` uuid PK | |
| `kind` | `image` (default) / `html` / `slides` / `custom` |
| `title` | NOT NULL, ≤300 |
| `subtitle` | ≤300 |
| `image_url` | `http(s)://`, обязателен при `image` |
| `link_url` | `http(s)://` или `/путь` (не `//`) |
| `content_html` | санитизирован `ammonia`, ≤20 000, обязателен при `html` |
| `custom_html` | мягкая санитизация, обязателен при `custom` |
| `slides` jsonb `[]` | ≤10, ≥1 при `slides` |
| `buttons` jsonb `[]` | ≤3, `{label 1..60, url, style}` |
| `theme` | `default, halloween, romance, new-year, horror, sci-fi, family, summer` |
| `targets` jsonb `[{"type":"all"}]` | цели показа (страница, путь, шаблон) |
| `exclude_paths` text[] | ≤20; `/admin/*` всегда исключён |
| `priority`, `position` | |
| `is_active` | |
| `starts_at`, `ends_at` | CHECK `banners_window` |

CHECK `banners_kind_content`; индекс `banners_active_idx (priority DESC, position) WHERE is_active`.

## catalog_entity_ords / catalog_person_ords
Плотные номера для слоя Б поиска (`20261217100000_catalog_unified_ords.sql`; `catalog_entity_ords` — переименованная `catalog_book_ords`, последовательность осталась `catalog_book_ords_ord_seq`).

- `catalog_entity_ords`: `entity_id` PK → entities CASCADE, `ord int GENERATED ALWAYS AS IDENTITY (MINVALUE 0 START 0) UNIQUE`, `text_hash bigint` (отпечаток текста в Tantivy, NULL — нет в индексе), timestamps.
- `catalog_person_ords`: то же для `person_id`; в Tantivy `ord` человека несёт бит `PERSON_FLAG = 1 << 32`.

Пишет только `index::sync`.

## catalog_manual_ranks
Ручной порядок (`20261209100000_catalog_book_ranks.sql`): `entity_id` PK → entities CASCADE, `rank int NOT NULL UNIQUE CHECK (1..65535)`, timestamps. Пишут `nexus books ranks` и `PUT /admin/books/ranks`.

## ai_threads / ai_messages / ai_prompts
Обсуждения с ИИ на ключе пользователя.
- `20261215100000_catalog_ai_tutor.sql` — книги; `20261223100000_catalog_ai_threads_people.sql` — `person_id`; `20261224100000_catalog_ai_threads_tags_studios.sql` — `tag_id`, `studio_id`. CHECK `ai_threads_one_target`: `num_nonnulls(entity_id, person_id, tag_id, studio_id) = 1`. Частичные индексы `ai_threads_person_idx`, `ai_threads_tag_idx`, `ai_threads_studio_idx`. Лимит — 500 обсуждений на цель.
- `ai_prompts` (`20261216100000_catalog_ai_prompts.sql`) — промпты по `key`/`scope` (включая `person`).
- Ключи пользователя — `user_ai_providers` (создаётся в той же миграции, что и тьютор; ручки `/me/ai-providers` в каталоге).

## catalog_ai_providers
Провайдеры ИИ админки (2026-11-19): slug, kind (Anthropic / OpenAI-совместимый), `base_url`, `model`, ключи (шифрует `pgcrypto`, нужен `AI_SECRET_KEY`), `workers`, `per_request`, `effort`, `is_default`.

## Удалённые таблицы
| Таблица | Куда делась |
|---|---|
| `entity_tmdb` | `entities.external_ids.tmdb` (`20261027100000_external_ids.sql`) |
| `archived_tmdb` | поля `tmdb_id`/`manual` документа архива Tantivy |
| `entity_tmdb_data`, `person_tmdb_data` | сырые ответы TMDB больше не храним |
| `episodes` | `metadata.episodes` сезона |
| `awards` (v1) | новая модель `award_*` |

## catalog_sort_overrides
Ручные правки сортировок (`20261228100000_catalog_sort_overrides.sql`, 2026-12-05): `entity_id` → entities CASCADE, `sort` (recommended, new, title, popular, rating, trending, top_rated, awarded, editorial), `position` 1..10000 **или** `excluded = true` (CHECK: ровно одно), `updated_by`, timestamps; PK `(entity_id, sort)`. Место уникально внутри (вид, сортировка) — проверка в коде. Логика — [[Catalog — поиск (Tantivy)#Ручные правки сортировок]].

## catalog_editorial
Не используется с 2026-12-06: «Выбор редакции» — балл `entities.editorial_score` (0–10, миграция `20270101100000`). Таблицу можно удалить отдельной миграцией.

## catalog_people_ranking, catalog_people_overrides
- `catalog_people_ranking` (одна строка): `role_weights`, `kind_weights`, `sharpness` (1..32), `mix_shares` — настройки известности и долей ролей на главной `/people`.
- `catalog_people_overrides`: `person_id`, `tab` (`all` / вид / роль), `position` или `excluded`.
- `person_stats.kinds text[]` — виды работ человека (вкладки).

## Расхождения и уточнения
- Исходник называет раздел «Сезоны и серии — `entities (kind = season)` + `episodes`», хотя таблица `episodes` дропнута; здесь серии описаны только как `metadata.episodes`.
- Заголовок «`catalog_entity_ords` (бывшая `catalog_entity_ords`)» — опечатка, правильно «бывшая `catalog_book_ords`» (подтверждено `ALTER TABLE ... RENAME` в миграции).
- `catalog_manual_ranks` в исходнике помечена «та же миграция» (unified_ords), на деле создана в `20261209100000_catalog_book_ranks.sql`.
- «Фасеты Meilisearch (`award_slugs`…)» у премий устарели: фасеты премий — термы `award:<slug>` / `award:<slug>:<год>` поля `facet` в Tantivy и битовые карты `awardyear`/`awarded` слоя Б.
- В исходнике раздел о памяти слоя Б и опечатках оказался внутри описания `catalog_rank_kinds`; перенесён в [[Catalog — поиск (Tantivy)]].
- Добавлены отсутствовавшие в таблицах исходника `ai_prompts` и упоминание `user_ai_providers`.
