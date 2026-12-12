---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/awards.rs
---
# Тесты — awards

Премии: публичный раздел (список, премия с церемониями, церемония с категориями) и блок «Награды» на карточке работы и в профиле человека. Данные премий пишутся прямо в БД хелперами `Ctx::oscar/category/nominate` (в комментарии сюиты: «админки премий нет»). Запуск: `make test-one T=awards`. **2 теста**, фикстура `fixtures/catalog.sql` (`dune-2021`, `dune-part-two-2024`, `timothee-chalamet`), индекс не нужен.

## Покрытие по эндпоинтам/темам

### Публичный раздел премий
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `awards_section` | Список: премия без номинаций видна, `editions_count`, `first_year/latest_year`. Страница премии: `kinds`, церемонии с `season_year`, `nominations_count`, `top` — две победы одной работы = одна плитка. Церемония: место, категории по `position`, победитель первым, `entity.cover_url`, номинация «не из каталога» именем (`entity = null`), актёрская — работа + человек + `role`. Фильтры `?kind=movie/game`, `?q=` (по title, не по full_title); 400 на `kind=comic`; 404 нет премии / нет года. | [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /awards, /awards/{slug}, /awards/{slug}/{year}]] |

### Награды на карточках
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `awards_on_cards` | Без номинаций `awards: []` (поле есть); на карточке работы победы сверху, ссылки award/year/category; в профиле человека — номинация с работой; после удаления номинаций карточка пустеет. | [[Catalog — API#Сущности\|GET /entities/{slug}]], [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /people/{slug}]] |

## Тестовые данные

`fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book), `dune-2021`, `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody`; титры (Шаламе — актёр «Пол Атрейдес» в `dune-2021`, Вильнёв — режиссёр). БД — `test_utils::db(&nexus::MIGRATOR, &["catalog"])`, пользователи — через `POST /api/v1/auth/dev/login` (`login`, `role`).
- Данные премий без фикстуры: хелперы `Ctx::oscar()` (премия `oscar` «Оскар», церемония 2022 / сезон 2021, место «Dolby Theatre»), `category(slug, title, position)` (`best-picture` «Лучший фильм», актёрская), `nominate(...)` (фильм/человек+фильм+роль, `won`), плюс номинация без сущности (`entity = null`).
- Проверки: `/awards` (`total`, `editions_count`, `first_year`/`latest_year`), `/awards/oscar` (`kinds = ["movie"]`, `nominations_count = 4`, `top`), `/awards/oscar/2022` (категории по `position`, победитель первым, `cover_url`), фильтры `kind=movie|game`, `q=оскар` (регистр/кириллица), `kind=comic` → 400, `/awards/nobel` и `/awards/oscar/1999` → 404; блок `awards` на карточке `dune-2021` и в профиле `timothee-chalamet` (выигранные сверху).

## Что ещё покрыть

- P2 `awards_list_pagination_edges` — `GET /awards?limit=0|101` → 400, `offset` за концом → пустые items, `total` неизменен.
- P2 `award_year_not_a_number_is_400` — `GET /awards/oscar/abc`, `/awards/oscar/-1`.
- P2 `award_deleted_entity_cascades_nominations` — удаление сущности через админку → номинации каскадом/`entity = null`, карточка премии 200.
- P2 `award_query_unicode_and_short` — `q=` пустой, эмодзи, `ё`.
- P2 `person_awards_order_and_dedup` — человек с двумя номинациями за одну работу в разных категориях.
- P3 `awards_responses_cacheable` — ETag/Cache-Control на публичных ручках.
- P3 `award_slug_with_year_alias` — `AwardDirectory::by_slug("oscar-2024")` → комната церемонии.
- Нагрузочные сценарии: `GET /awards/{slug}/{year}` (k6, 50 VU, 3 мин) — p95 < 100 мс, ≥ 200 RPS; батч-запросы `by_ids` без N+1 (число SQL на запрос ≤ 5).

## Оценка
- **Нужен ли:** оба ценные и не дублируются. Doc-комментарий `awards_section` («премия заводится в админке, церемония наполняется одним PUT») устарел — тест пишет в БД напрямую; поправить комментарий.
- **Расхождение с докой:** в [[Catalog — API#Премии]] описаны `POST/PATCH/DELETE /admin/awards…`, `PUT /admin/awards/{slug}/{year}/nominations` и т.д., но в роутерах `modules/catalog/src` таких путей нет (grep `routes!`/`path =`), а тест прямо говорит «админки премий нет». ⚠ Либо дока устарела, либо админку удалили — сверить и поправить заметку.
- **Дыры:** пагинация `/awards` (`limit/offset`), премии с `kinds` для нескольких видов, `top` ≤ 5, порядок списка премий по `position`, награды в карточке через `AwardDirectory` (комнаты `oscar-2024`) — не проверены.
- **Нагрузка:** низкий трафик; разве что `GET /entities/{slug}` целиком (блок наград добавляет запрос к карточке — горячий эндпоинт).
