---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/paintings.rs
---
# Тесты — paintings

Страница картины: фрагменты полотна (кропы), исходник для зума (`image_url`, `iiif_base`) и разбор (`analysis`) в `metadata`, плюс валидация сидов `seeds/paintings/*.json`. Запуск: `make test-one T=paintings`. **5 тестов** (4 `#[tokio::test]` + 1 `#[test]`), фикстура `fixtures/catalog.sql`, картину `night-watch` создаёт сам тест через `POST /admin/entities`; поиск и ISR выключены.

## Покрытие по эндпоинтам/темам

### Фрагменты
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `fragments_come_with_the_card` | Без фрагментов в карточке `fragments: []`; PUT → 200, сортировка по `position`, crop и description сохраняются; те же фрагменты в карточке; повторный PUT заменяет список целиком; `position` сохраняется. | [[Catalog — API#Сущности, люди, теги\|PUT /admin/entities/{id}/fragments]], [[Catalog — API#Сущности\|GET /entities/{slug}]] |
| `crop_must_stay_inside_the_canvas` | 400: crop вылезает вправо/вниз, x<0, нулевая ширина; фрагменты у не-картины (фильм) → 400. | [[Catalog — API#Сущности, люди, теги\|PUT /admin/entities/{id}/fragments]] |

### Исходник и разбор в metadata
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `source_image_and_analysis_live_in_metadata` | Создание картины с `image_url/width/height`, `iiif_base` (хвостовой `/` обрезается), `analysis{text, points}`, `trivia` — всё в карточке; `analysis.audio_url` отсутствует. | [[Catalog — API#Сущности, люди, теги\|POST /admin/entities]] |
| `source_image_is_validated` | 400: размеры без пары/без файла, `file://` URL, `analysis` без текста / пустой текст / пустой title тезиса, `audio_url` запрещён. | [[Catalog — API#Сущности, люди, теги\|POST /admin/entities]] |

### Сиды
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `painting_seeds_directory_is_valid` (unit) | `seeds/paintings`: 15–20 JSON, уникальные slug, обязательные `the-night-watch/las-meninas/guernica`; analysis 2–4 абзаца, 2–10 тезисов (≤120/≤600), 3–20 фрагментов, crop внутри полотна, площадь ≥ 0.025. | [[Catalog — импорты и данные#Сиды]] |

## Тестовые данные

`fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book), `dune-2021`, `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody`; титры (Шаламе — актёр «Пол Атрейдес» в `dune-2021`, Вильнёв — режиссёр). БД — `test_utils::db(&nexus::MIGRATOR, &["catalog"])`, пользователи — через `POST /api/v1/auth/dev/login` (`login`, `role`).
- Картину `night-watch` создаёт сам тест: `create_painting(metadata)` → `POST /admin/entities` (admin через dev-login), ждёт 201. `self_portrait()` — эталонный фрагмент.
- Фрагменты: `PUT /admin/entities/{id}/fragments` c `{"fragments":[{title, crop:{x,y,width,height}, description}]}`; невалидные кропы: `x=0.9,width=0.2` (вправо), `y=0.95,height=0.2` (вниз), `x=-0.1`, `width=0.0` → 400; фрагменты у фильма `dune-2021` → 400.
- Metadata: `image_url`, `image_width 6720`, `image_height 5544`, `iiif_base` с хвостовым `/` (обрезается), `analysis {text, points[]}`, `trivia`; невалидные варианты (ширина без URL, не-https, неверные типы) → 400 (7 проверок).
- Сиды `seeds/paintings/*.json`: 15–20 картин, уникальные slug, `analysis.text` не пустой, заголовки ≤ 120, тексты точек ≤ 600.

## Что ещё покрыть

- P1 `fragments_put_requires_admin` — `PUT /admin/entities/{id}/fragments`: guest 401, user 403.
- P1 `iiif_and_image_url_reject_javascript_and_private_hosts` — `javascript:`, `http://127.0.0.1` в `image_url`/`iiif_base` → 400.
- P2 `fragments_unknown_entity_is_404` — несуществующий uuid.
- P2 `fragment_title_length_limits` — title 0/120/121 символ (эмодзи считаются как символы, не байты).
- P2 `fragments_limit_count` — 0 и максимум+1 фрагментов.
- P2 `fragments_put_bumps_entity_updated_at` — Flat First.
- P2 `crop_exact_edges_are_valid` — `x+width = 1.0`, `y+height = 1.0` → 200.
- P3 `painting_card_etag_changes_after_fragments_update` — ETag карточки.
- Нагрузочные сценарии: `GET /entities/{slug}` картины с 20 фрагментами (k6, 50 VU, 3 мин) — p95 < 80 мс, ≥ 250 RPS.

## Оценка
- **Нужен ли:** все ценные. `painting_seeds_directory_is_valid` — проверка контента, а не кода (падает при добавлении 21-й картины) — это осознанный «линтер сидов», но жёсткие границы 15–20 стоит вынести в константу или ослабить.
- **Дыры:** права на `PUT /admin/entities/{id}/fragments` (401/403) и несуществующий id (404) не проверены; лимиты ≤20 фрагментов, `title` ≤120, `description` ≤600 из доки — не проверены HTTP-тестом (только в сидах). В доке указан `GET /entities/{slug}/fragments`, но в роутерах такого пути нет — ⚠ дока устарела (фрагменты отдаются в карточке).
- **Нагрузка:** нет отдельного; карточка картины — часть `GET /entities/{slug}`.
