---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/seasons.rs
---
# Тесты — seasons

Сезоны сериалов (сущность `kind=season`, сериал в `parent_id`) и их серии (массив в `metadata.episodes` сезона, отдельной таблицы нет): админка, три ручки чтения, исключение сезонов из разделов каталога, оценка сезона. Запуск: `make test-one T=seasons`. **12 тестов**, фикстура `fixtures/catalog.sql` (сериал `no-date`); поиск и ISR выключены.

## Покрытие по эндпоинтам/темам

### Создание сезона
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `season_needs_a_series` | 400: сезон без `series_slug`; родитель не сериал (`dune-2021`); `series_slug` у фильма; сезон без `metadata.number`. | [[Catalog — API#Сущности, люди, теги\|POST /admin/entities]] |
| `deleting_a_series_takes_its_seasons` | DELETE сериала → 204, сезон каскадно удалён (`/seasons/{slug}` → 404). | [[Catalog — API#Сущности, люди, теги\|DELETE /admin/entities/{id}]] |
| `patching_a_season_keeps_its_episodes` | PATCH сезона с `metadata` без серий не стирает серии. | [[Catalog — API#Сущности, люди, теги\|PATCH /admin/entities/{id}]] |

### Чтение
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `season_is_an_entity_of_its_series` | Карточка сезона: id, kind, number, `series.slug`, пустой рейтинг, `my_rating=null`, `episodes=[]`; список сезонов сериала (number, episode_count, status, premiere_date); 404 нет сериала / нет сезона. | [[Catalog — API#Сущности\|GET /seasons/{slug}, GET /entities/{slug}/seasons]] |
| `seasons_order_specials_last` | Порядок 1, 2, 0 (спецвыпуски в конце). | [[Catalog — API#Сущности\|GET /entities/{slug}/seasons]] |
| `seasons_stay_out_of_the_catalog` | `/entities?kind=series` — только сериал; `kind=season` → 0; `/admin/entities?kind=season` показывает сезон. | [[Catalog — API#Сущности\|GET /entities]], [[Catalog — API#Сущности, люди, теги\|GET /admin/entities]] |
| `season_rating_is_its_own` | Оценка сезона через `PUT /social/entities/{slug}/review` → 201; в списке сезонов `rating.value/count`, `my_rating` для пользователя и null для гостя; рейтинг сериала не смешивается (count 0). | [[Social — API#Рецензии и оценки\|PUT /entities/{slug}/review, GET /entities/{slug}/rating]] |

### Серии
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `episodes_are_replaced_as_a_whole` | PUT → 200; серии в карточке по номеру; нет кадра → `still_url=null`; повторный PUT заменяет целиком; 400: дубль номера, размеры кадра без кадра. | [[Catalog — API#Сущности, люди, теги\|PUT /admin/seasons/{id}/episodes]] |
| `episodes_do_not_leak_into_metadata` | `metadata.episodes` не отдаётся ни в карточке, ни в списке сезонов; `episode_count` берётся из metadata. | [[Catalog — API#Сущности\|GET /seasons/{slug}]] |
| `season_card_caps_episodes` | 120 серий → в карточке 100, с 1 по 100. | [[Catalog — API#Сущности\|GET /seasons/{slug}]] |
| `episode_ids_survive_a_rewrite` | При перезаписи серии с тем же номером `id` и `created_at` сохраняются, `updated_at` меняется. | [[Catalog — API#Сущности, люди, теги\|PUT /admin/seasons/{id}/episodes]] |

## Тестовые данные

`fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book), `dune-2021`, `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody`; титры (Шаламе — актёр «Пол Атрейдес» в `dune-2021`, Вильнёв — режиссёр). БД — `test_utils::db(&nexus::MIGRATOR, &["catalog"])`, пользователи — через `POST /api/v1/auth/dev/login` (`login`, `role`).
- Сезоны создаёт хелпер `create_season(number, slug, title)` → `POST /admin/entities` (`kind=season`, `parent_id` = `no-date`, 201); примеры slug `no-date-season-2`, номера 1, 2 и 0 (спецвыпуски — последними).
- Серии: `PUT /admin/seasons/{id}/episodes` с `{"episodes":[{number, title, runtime_minutes, still_url, still_width, ...}]}` — заменяются целиком (2 → 1); дубль `number` → 400, `still_width` без `still_url` → 400.
- Проверки: карточка `/seasons/{slug}` (`kind`, `metadata.number`, `series.slug`, `rating = {value:null,count:0}`, `my_rating`, `episodes`), список `/entities/no-date/seasons` (`episode_count`, `status = ended`, `premiere_date`), 404 для `no-such-series`/`no-such-season`, оценка сезона через `/api/v1/social` (201, `rating.value = 9.0`), сезоны не попадают в разделы каталога.

## Что ещё покрыть

- P1 `episodes_put_requires_admin` — `PUT /admin/seasons/{id}/episodes`: guest 401, user 403.
- P1 `season_rating_publishes_event_after_commit_with_ids_only` — оценка сезона: событие `Entity` после commit, `data` без чисел/текстов.
- P2 `season_requires_series_parent` — `kind=season` без `parent_id` или с родителем-фильмом → 400.
- P2 `duplicate_season_number_in_series_is_409` — два сезона №2 одного сериала (уникальный индекс).
- P2 `deleting_series_cascades_seasons` — каскадное удаление сезонов и их оценок.
- P2 `episodes_put_unknown_or_non_season_id` — uuid фильма → 400, несуществующий → 404.
- P2 `episode_limits` — `number <= 0`, `runtime_minutes` отрицательный, title 0/лимит+1, 500+ серий.
- P2 `season_rating_updates_series_counters_separately` — оценка сезона не меняет `rating` сериала (триггеры счётчиков).
- P3 `seasons_list_my_rating_for_logged_user` — `my_rating` в списке сезонов для автора оценки.
- Нагрузочные сценарии: `GET /entities/{slug}/seasons` и `/seasons/{slug}` (k6, 50 VU, 3 мин) — p95 < 80 мс, ≥ 250 RPS; `PUT episodes` с 300 сериями — < 500 мс.

## Оценка
- **Нужен ли:** все ценные, мелкие и сфокусированные. Лёгкое пересечение: `episodes_are_replaced_as_a_whole` и `episode_ids_survive_a_rewrite` оба проверяют повторный PUT — допустимо (разные инварианты).
- **Дыры:**
  - В доке есть `GET /seasons/{slug}/episodes` (`Page<Episode>`, limit 50), но такого пути в роутерах нет и тестов нет — ⚠ дока устарела или эндпоинт удалён; серии >100 сейчас недоступны клиенту вообще.
  - Права на `PUT /admin/seasons/{id}/episodes` (401/403), 404 на несуществующий id, PUT серий для не-сезона (400?) — не проверены.
  - Лимиты полей серии (длина title, runtime) — не проверены.
- **Нагрузка:** `GET /entities/{slug}/seasons` и `GET /seasons/{slug}` (страницы сериалов, `my_rating` на пользователя — запрос к social через директорию).
