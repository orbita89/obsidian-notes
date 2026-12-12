---
tags: [nexus, backend, catalog, api]
updated: 2026-12-05
source: .docs/backend/catalog.md <endpoints>, modules/catalog/src/lib.rs (router)
---

# Catalog — API

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · Данные: [[Catalog — таблицы]] · Поиск: [[Catalog — поиск (Tantivy)]]

> [!note] Общее
> - Все пути — от `/api/v1/catalog`. Swagger: http://localhost/docs → **Select a definition → Каталог**, схема `/api-docs/catalog.json`, контракт в репо — `documents/api/catalog.json` (обновляется `make openapi`).
> - Ошибки: `{"error", "code"}` (+ `field` у валидации, `AppError::Invalid`). Неразобранный JSON → 400 (`shared::extract::JsonBody`).
> - Пагинация: `?limit=1..100&offset=` (по умолчанию 20; вне диапазона — прижимается к границам) → `{items, total, limit, offset}`.
> - Чтение — без авторизации; `/admin/...` — только роль `admin` (иначе 401/403). Гость-или-пользователь — `Option<AuthUser>` (неверный токен → 401).
> - Список маршрутов сверен с `router()` в `modules/catalog/src/lib.rs`.

## Публичное чтение

### Сущности
| Метод | Путь | Что делает |
|---|---|---|
| GET | `/entities` | Список видимых. Фильтры `kind`, `tag`, `year`, `studio` (slug); `sort`: `recommended` (по умолчанию), `trending`, `top_rated`, `new`, `soon`, `title`, `popular`, `rating`… `q` → **400 `use_search`** (искать — `/search`). Сезоны не входят |
| GET | `/entities/{slug}` | Карточка из PostgreSQL: все поля, `studios [{slug,name,logo_url}]`, теги (жанры первыми), участники по `position`, `related`, `awards`, `fragments` (у картин). Скрытая — 404; админу — 200 |
| GET | `/entities/{slug}/fragments` | Фрагменты полотна `[Fragment]` (`crop` в долях 0–1) |
| GET | `/entities/{slug}/seasons` | Сезоны сериала `{items: [...]}` без `total`: номер, даты, `episode_count`, `status`, обложка, `rating {value,count}`, `my_rating` |
| GET | `/entities/{slug}/neighbors` | Соседи в той же выдаче, что `/search` (те же фильтры и `sort`) → `{prev, next}`; нет в выдаче — оба `null`; `sort=random` → 400 |
| GET | `/entities/{slug}/similar` | Похожие: тот же `kind`, ≥1 общий тег, без самой и связанных, по баллу затем новее; `limit` 1–24 (12) → `Page<EntitySummary>`; нет тегов — пустая страница; скрытая — 404; индекс недоступен — 503 |
| GET | `/seasons/{slug}` | Карточка сезона + `series`, `rating`, `my_rating`, `episodes` (до 100) |
| GET | `/seasons/{slug}/episodes` | `Page<Episode>`, `limit` по умолчанию **50** |

**`related`** — одна лента `[{...EntitySummary, relation: prequel|sequel|remake}]` по `release_date` (без даты — в конце, затем `position`, затем заголовок).

### Люди, теги, студии, премии, баннеры
| Метод | Путь | Что делает |
|---|---|---|
| GET | `/people` | Публичные люди по алфавиту, `q` — подстрока (БД) |
| GET | `/people/{slug}` | Человек + работы в активных (новые сверху), `photos`, `awards`, `likes_count`, `liked`, `rating`, `reactions` (через `PersonLikes` из `social`). Все работы скрыты — 404 |
| GET | `/tags` | Все теги: `kind`, `description`, `entities_count`, `by_kind`; без пагинации; `?kind=genre\|tag`, `?entity_kind=` |
| GET | `/tags/{slug}` | Тег; нет — 404 |
| GET | `/studios/{slug}` | Студия (`origin_country`, `headquarters`, `homepage`, `description`, `parent`, `entities_count`); данные компании из TMDB при первом открытии |
| GET | `/awards` | `Page<AwardListItem>`; `?kind=`, `?q=` |
| GET | `/awards/{slug}` | Премия + церемонии (`top` — до 5 победителей) |
| GET | `/awards/{slug}/{year}` | Церемония: категории и номинации (`entity`, `person`, `name`, `role`, `won`…) |
| GET | `/banners?path=` (`?page=` — совместимость) | Баннеры страницы; `path` начинается с `/`, ≤2048; кэш `max-age=60` |

### Поиск (Tantivy)
| Метод | Путь | Что делает |
|---|---|---|
| GET | `/search` | Весь поиск сайта по видимым: `q` (пустой — все), `kind` (повтор или через запятую — ИЛИ), `tag`, `year` / `year_from`+`year_to`, `studio`, `studio_slug`, `publisher`, `museum`, `country` (ИЛИ), `person` (+`role`), `award`, `award_year`, `awarded`, `has_cover`, `language`, `sort`, `limit`/`offset` |
| GET | `/search/people` | Поиск людей: `q` ≤300 (кириллица/латиница, опечатки, префикс), `known_for` |
| GET | `/search/studios` | Подсказки фильтра студии → `[{name, slug, count, logo_url}]`, `limit` 1–50 (10) |
| GET | `/search/publishers` | Подсказки издателя/разработчика → `[{name, count, logo_url}]` |
| GET | `/search/tags` | Теги, существующие у работ данного `kind` → `[{slug, name, kind, count}]` |
| GET | `/search/museums` | Подсказки музея |
| GET | `/search/countries` | `[{code, count}]` (ISO alpha-2) |

Подсказки: `q` длиннее 200 → 400; индекс недоступен → 503. Детали фильтров и сортировок — [[Catalog — поиск (Tantivy)]].

### Холодный архив
| Метод | Путь | Что делает |
|---|---|---|
| GET | `/archive/search` | `q` 1–200 (все слова в `title`/`orig_title`), `limit` 1–20, `offset` 0–1000 → `Page<ArchiveDoc>` |
| GET | `/archive/stats` | `{total, by_kind}` по всем `EntityKind::ALL` |
| GET | `/archive/entities/{slug}` | Документ архива (название, оригинальное, дата, постер); 404 / 503 (архив не настроен) |
| POST | `/archive/entities/{slug}/restore` | Публичный возврат на сайт с данными TMDB → 201 `EntityDetail` (уже на сайте — 200); 404, 409 `not_restorable`/`kept_in_archive`, 429 (`ARCHIVE_RESTORE_PER_HOUR`), 503 `restore_unavailable` |

Подробно — [[Catalog — архив и публикация]].

## Пользователь (AuthUser)

### Читалка
| Метод | Путь | Что делает |
|---|---|---|
| GET / HEAD | `/books/{slug}/epub` | EPUB из архива `.arx`: `metadata.public_read` — всем, иначе `vip`/`admin`. 200 `application/epub+zip`; 401 гость, 403 роль, 404, 503 (архивы не настроены) |

### ИИ-обсуждения («тьютор»)
| Метод | Путь | Что делает |
|---|---|---|
| GET / POST | `/books/{slug}/tutor` | Свои обсуждения книги / начать (201 `AiThread`) |
| GET / POST | `/entities/{slug}/tutor` | То же для произведения любого вида |
| GET / POST | `/people/{slug}/tutor` | Для человека |
| GET / POST | `/tags/{slug}/tutor` | Для тега |
| GET / POST | `/studios/{slug}/tutor` | Для студии |
| GET | `/me/tutor` | `Page<AiThreadWithEntity>` (одно из `entity`/`person`/`tag`/`studio` заполнено) |
| GET / DELETE | `/tutor/{id}` | Обсуждение / удалить |
| POST | `/tutor/{id}/messages` | Сообщение, ответ потоком SSE |
| GET / POST | `/me/ai-providers` | Свои ключи ИИ (`user_ai_providers`) |
| PATCH / DELETE | `/me/ai-providers/{id}` | |
| POST | `/me/ai-providers/{id}/test` | Пробный запрос |

404 — нет цели; 409 — больше 500 обсуждений.

## Админка (`admin`)

### Сущности, люди, теги
| Метод | Путь | Что делает |
|---|---|---|
| GET | `/admin/entities` | Все, включая скрытые и сезоны; фильтры как у `/entities` + `q` (ILIKE по БД) + `active` |
| POST | `/admin/entities` | Создать (`tags`, `active`, `series_slug` для сезона) → 201 |
| PATCH | `/admin/entities/{id}` | Изменить; `null` очищает; `metadata` целиком; `active` ставит `active_manual`; `kind` не меняется |
| PATCH | `/admin/entities/{id}/stream` | То же, ход публикации SSE |
| DELETE | `/admin/entities/{id}` | Каскадно → 204 |
| POST | `/admin/entities/{id}/cover` | Обложка книги AVIF, multipart, ≤10 МБ (`BOOK_COVERS_DIR`) |
| PUT | `/admin/entities/{id}/fragments` | Заменить фрагменты (≤20, `title` ≤120, `description` ≤600) |
| PUT | `/admin/seasons/{id}/episodes` | Заменить серии сезона целиком |
| PUT | `/admin/entities/{id}/tags` | `{"tags": [slug]}`; неизвестный тег — 400 со списком |
| POST | `/admin/entities/{id}/credits` | `person_id`, `role`, `character_name`, `position` → 201; дубль — 409; неизвестный `person_id` — 400 |
| DELETE | `/admin/entities/{id}/credits/{credit_id}` | → 204 |
| PUT | `/admin/entities/{id}/relations` | `{kind, to_id, position?}`; с собой — 409 `self_relation`; дубль — 409 |
| DELETE | `/admin/entities/{id}/relations/{to_id}?kind=` | → 204 / 404 |
| POST | `/admin/people` | → 201 |
| PATCH / DELETE | `/admin/people/{id}` | `photos` — до 20 https, первая главная |
| POST | `/admin/tags` | `slug`, `name`, `kind`, `description` ≤20 000 → 201 |
| PATCH / DELETE | `/admin/tags/{id}` | Ответ сразу; переиндексация и ISR сущностей тега — в фоне |

**Проверки:** slug — `a-z0-9`, одиночные дефисы, ≤100; занятый — 409. Названия ≤300, обрезка пробелов. `cover_url`/`photo_url` — `http(s)://`. `role` — `a-z_`.

### Премии
| Метод | Путь |
|---|---|
| POST | `/admin/awards` (201; 409 slug) |
| PATCH / DELETE | `/admin/awards/{slug}` (DELETE с номинациями — только `?force=true`) |
| POST | `/admin/awards/{slug}/editions` |
| PATCH / DELETE | `/admin/awards/{slug}/editions/{year}` |
| POST | `/admin/awards/{slug}/categories` |
| PATCH / DELETE | `/admin/awards/{slug}/categories/{category_slug}` (DELETE с номинациями — 409) |
| PUT | `/admin/awards/{slug}/{year}/nominations` — заменить церемонию целиком (путь импорта) |
| POST | `/admin/awards/{slug}/{year}/nominations?category=` |
| DELETE | `/admin/awards/nominations/{id}` |

### Баннеры
| Метод | Путь | |
|---|---|---|
| GET | `/admin/banners` | `?target=`, `?page=`, `?q=`, пагинация |
| POST | `/admin/banners` | валидация `Draft::validate` → 400 с `field` (`slides[1].image_url`…) |
| PATCH / DELETE | `/admin/banners/{id}` | массивы заменяются целиком |

Санитизация: `content_html` — строгий allowlist `ammonia` (`p, br, h2–h4, strong, em, a, img…`); `custom_html` — мягкий builder + `sanitize_css`.

### Поиск и индексы
| Метод | Путь | Что делает |
|---|---|---|
| GET | `/admin/search/indexes` | Индексы Tantivy (`catalog`, `collections`, `archive`): docs, db_docs, сегменты, байты, `schema_version`, операция и прогресс |
| POST | `/admin/search/indexes/{id}/rebuild?force=` | `id` = `catalog\|all\|book\|movie\|series\|game\|painting\|people` (`film`=`movie`) → 202; 409 — идёт операция или новый индекс < `SEARCH_REINDEX_MIN_PERCENT`; 503 |
| POST | `/admin/search/indexes/{id}/merge` | Слияние сегментов (`catalog`, `collections`) → 202 |
| POST | `/admin/search/indexes/catalog/sidecar` | Пересобрать слой Б → 202 |
| GET | `/admin/search/sidecar` | Части слоя Б, память процесса |
| GET | `/admin/search/sidecar/item?slug=` | Что слой Б знает о сущности/человеке |
| GET | `/admin/search/layout` | Устройство индекса: файлы, поля, порядки, фильтры |
| GET | `/admin/search/explain` | Разбор запроса (шаги, BM25, итог) |
| POST | `/admin/search/entities` | Дослать сущности `{slugs}` или `{ids}` (1–1000) → `{indexed, removed}` |
| POST | `/admin/search/reindex` (`/stream`) | Полная перестройка (`?force=true`) → `ReindexResult`; 409 |
| GET / PUT | `/admin/books/ranks` | Ручной порядок книг (до 65 535 мест) |
| POST | `/admin/books/sidecar` | Пересобрать слой Б |
| GET | `/admin/books/index` | Состояние индекса (`BooksIndexStatus`) |
| POST | `/admin/books/index/rebuild` · `/merge` · `/cache` | Перестройка / слияние / сброс кэша |

### Рейтинги и сортировки
| Метод | Путь | Что делает |
|---|---|---|
| POST | `/admin/tmdb/stats/stream` | «Обновить рейтинги»: дампы TMDB + IMDb → `entity_stats`, балл, перестройка; 409 |
| POST | `/admin/tmdb/active/stream` | «Пересобрать активные»: `?count=` (80000, 0–1 000 000) |
| GET | `/admin/ranking` | Настройки балла |
| POST | `/admin/ranking/preview` | Топ по формуле без записи, `limit` 1–200 (50) |
| PUT | `/admin/ranking/stream` | Сохранить и применить |
| GET | `/admin/ranking/kinds` | Настройки всех видов |
| POST | `/admin/ranking/kinds/{kind}/preview` | Топ вида |
| PUT | `/admin/ranking/kinds/{kind}/stream` | Сохранить, пересчитать балл, обновить слой Б (ISR не трогается) |

### Архив
| Метод | Путь | Что делает |
|---|---|---|
| POST | `/admin/archive/demote` | `{slugs}` 1–100 → `{archived, skipped[{slug, reason: not_found\|no_tmdb\|in_use}]}` |
| POST | `/admin/archive/promote/{slug}` | Вернуть (с TMDB или «скелетом») |

### Статика (ISR)
| Метод | Путь | Что делает |
|---|---|---|
| POST | `/admin/static/regenerate` | Пересборка в фоне `{all: true, kind}` (`movie, series, book, game, painting, person, tag, studio, award, collection, home`) |
| GET | `/admin/static/status` | Ход последней пересборки |
| POST | `/admin/static/pages` | Перерисовать пути сразу |

### ИИ и скрипты
| Метод | Путь | Что делает |
|---|---|---|
| GET / POST | `/admin/ai/providers` | Провайдеры (без ключей) / завести; 503 без `AI_SECRET_KEY` |
| PATCH / DELETE | `/admin/ai/providers/{slug}` | |
| POST | `/admin/ai/providers/{slug}/test` | «ответь OK» на каждый ключ |
| GET | `/admin/ai/prompts` | Промпты |
| PUT / DELETE | `/admin/ai/prompts/{key}/{scope}` | |
| POST | `/admin/ai/prompts/preview` | |
| GET | `/admin/scripts` | Реестр `SCRIPTS` |
| POST | `/admin/scripts/{id}/run` | → 202 `JobInfo`; 409 — задача уже идёт; 503 без `SCRIPTS_PYTHON` |
| GET | `/admin/scripts/{id}/report` · `/progress` | |
| GET | `/admin/scripts/jobs` · `/jobs/{job}?after=N` | Последние 20 задач, лог (5000 строк) |
| POST | `/admin/scripts/jobs/{job}/cancel` | |

## Ручные правки сортировок (часть «Сортировок»)
Выбрали формулу в `/admin/ranking/kinds` → в предпросмотре поправили места.

| Метод | Путь | Что делает |
|---|---|---|
| GET | `/admin/ranking/kinds/{kind}/sorts/{sort}/overrides` | `{pinned:[{slug,title,position}], excluded:[{slug,title}]}`; `sort` — 8 сортировок + `editorial` (у книг 5 + `editorial`); `soon` → 400. `kind=person`: `sort` = вкладка `/people` (`all`, вид, роль), `title` = имя |
| PUT | `/admin/ranking/kinds/{kind}/sorts/{sort}/overrides` | `{pinned:[{slug,position}], excluded:[slug]}` заменяет набор → 204; ≤1000, место 1..10000, без повторов (400), чужой slug → 404; сразу + ISR |

## «Выбор редакции» (2026-12-06)
Балл `editorial_score` 0–10 в карточке: `PATCH /admin/entities/{id}` `{"editorial_score": 8}`. Публично `sort=editorial` — сущности с баллом > 0 по баллу; места и исключения — как у любой сортировки. (Было 2026-12-05: ручной список `/admin/editorial/{kind}` — удалён.)

## Люди
Настройки известности — поле `people` строки `person` в `GET /admin/ranking/kinds`; сохраняются тем же `PUT /admin/ranking/kinds/person/stream` (шаг `people` — пересчёт известности). Отдельных `/admin/people/ranking` и `/admin/people/overrides` больше нет.

`/search/people?kind=book` — вкладка по виду работ; `facets.kinds` — счётчики.

## Расхождения и уточнения
- В исходнике `/search`, `/search/*`, `/entities/{slug}/similar` описаны как «Meilisearch» с ошибкой «503 — Meilisearch недоступен»; на деле — Tantivy (`catalog::index`), 503 — индекс не открыт/`SEARCH_INDEX_DIR` не задан.
- Эндпоинты `/me/ai-providers*` и `/admin/ai/prompts*` есть в роутере, но отсутствовали в таблице эндпоинтов исходника; тьюторские ручки были только в разделе таблиц — сведены сюда.
- Админские ручки книжного индекса (`/admin/books/index*`) остались от отдельного книжного индекса; после объединения они работают над тем же `catalog` (`CatalogIndex`).
