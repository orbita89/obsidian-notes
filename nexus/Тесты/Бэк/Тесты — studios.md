---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/studios.rs
---
# Тесты — studios

Студии: синхронизация таблицы `studios` из `metadata.studios` и данных компаний TMDB (`catalog::studios::sync`), страница студии (дозагрузка из подставного TMDB при первом открытии), фильтр `studio` в `GET /entities`, ссылки на студии в карточке, новая студия после правки в админке, уникальные slug одноимённых студий. Запуск: `make test-one T=studios`. **2 теста**, фикстура `fixtures/catalog.sql`, фейковый TMDB `/company/{id}` (923 — Legendary с материнской 174, иначе 404), `tmdb_api_key=None` по умолчанию.

## Покрытие по эндпоинтам/темам

### Синхронизация
| Тест | Что проверяет | Эндпоинт / доку |
|---|---|---|
| `studio_pages_and_their_films` | `sync` создаёт 3 студии (HBO без TMDB, Legendary и Warner с tmdb_id и `logo_url` w300), повтор — 0. | [[Catalog — импорты и данные]] |
| `same_named_studios_get_free_numbered_slugs` | Одноимённые/почти одноимённые студии получают `base`, `base-<tmdb_id>`, `base-2`; повторная синхронизация не натыкается на занятые slug. | — |

### Чтение и админка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `studio_pages_and_their_films` | Карточка: `studios` по порядку `metadata.studios` со slug/name/logo. `/entities?studio=` — фильмы студии, `sort=new&limit=1`, `total`; неизвестная студия → пусто. `/studios/{slug}` без ключа TMDB — данные из БД, `entities_count`; с ключом — полная страница из TMDB (headquarters, homepage, description, `parent`, новый логотип) один раз, дальше из БД; HBO без tmdb_id — не запрашивается; 404 TMDB запоминается. `/studios/nope` → 404. PATCH `metadata.studios` в админке сразу создаёт студию `studiya-elka` (ссылка в карточке, фильтр работает). | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /studios/{slug}]], [[Catalog — API#Сущности\|GET /entities?studio=, GET /entities/{slug}]], [[Catalog — API#Сущности, люди, теги\|PATCH /admin/entities/{id}]] |

## Тестовые данные

`fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book), `dune-2021`, `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody`; титры (Шаламе — актёр «Пол Атрейдес» в `dune-2021`, Вильнёв — режиссёр). БД — `test_utils::db(&nexus::MIGRATOR, &["catalog"])`, пользователи — через `POST /api/v1/auth/dev/login` (`login`, `role`).
- Фейковый TMDB `fake_tmdb()` (axum на случайном порту): `/company/923` — Legendary Pictures (US, материнская 174), остальное 404; журнал запросов `Arc<Mutex<Vec<i32>>>` (ожидается `[923, 174]`). `tmdb_api_key=None` по умолчанию.
- Данные пишутся `UPDATE entities SET metadata = '{"studios": [...]}'` и через `catalog::studios::Company {name, tmdb_id, logo_path, origin_country}`; кириллица → транслит (`studiya-elka`), одноимённые «Квартет И» → `kvartet-i`, `kvartet-i-2`, `kvartet-i-22`.
- Проверки: фильтр `GET /entities?studio=legendary-pictures` (`dune-2021`, `dune-part-two-2024`, total 2, сортировка), неизвестная студия → total 0; `/studios/{slug}` (`name`, `origin_country`, `entities_count = 2`, `description/parent = null`), несуществующая → 404; ссылки студий в карточке после правки в админке.

## Что ещё покрыть

- P1 `studio_page_tmdb_down_does_not_fail_page` — TMDB 500/таймаут при первом открытии → 200 из локальных данных, без повторного запроса на каждый хит.
- P1 `studio_tutor_requires_auth` — `/studios/{slug}/tutor` гостю 401.
- P2 `studio_sync_is_idempotent` — повторный `studios::sync` не создаёт дублей, `entities_count` стабилен.
- P2 `concurrent_first_open_fetches_tmdb_once` — 10 параллельных `GET /studios/{slug}` → один запрос в TMDB, одна строка.
- P2 `studio_removed_from_metadata_drops_link` — правка `metadata.studios` убирает связь и пересчитывает `entities_count`.
- P2 `search_studios_limits_and_unicode` — `GET /search/studios?q=` пустой/эмодзи/`limit=0|101`.
- P2 `studio_parent_cycle_is_safe` — материнская ссылается на дочернюю (TMDB-цикл) → без бесконечной загрузки.
- P3 `studio_slug_numbering_skips_taken` — при занятом `-2` выдаётся следующий свободный.
- Нагрузочные сценарии: `GET /studios/{slug}` (k6, 50 VU, 3 мин, TMDB замокан) — p95 < 100 мс; `GET /entities?studio=` — p95 < 150 мс, ≥ 150 RPS на 2 ГБ/2 ядра.

## Оценка
- **Нужен ли:** оба ценные. `studio_pages_and_their_films` — длинный сценарий из 4 тем; стоит разбить (sync / карточка / страница с TMDB / админка), иначе первая ошибка скрывает остальные.
- **Дыры:** `GET /search/studios` (подсказки фильтра, `limit` 1–50) — не в этой сюите (проверить `catalog.rs`); `/studios/{slug}/tutor`; TMDB 500/таймаут на странице студии; `entities_count` учитывает только видимые — не проверено.
- **Нагрузка:** `GET /entities?studio=…` (список каталога с фильтром — горячий), `GET /studios/{slug}` при холодном кэше (внешний TMDB на первом открытии).
