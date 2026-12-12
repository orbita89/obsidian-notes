---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/social.rs
---
# Тесты — social (коллекции и модерация)

Третья часть сюиты `app/tests/social.rs`: коллекции (CRUD, пункты, порядок, превью), особые подборки редакции (slug, оформление), обсуждение, связанные подборки, лайки подборок, поиск Tantivy и админка. **21 тест.**
Запуск: `make test-one T=social`. Фикстуры: `fixtures/catalog.sql`; `collection_items_limit` вставляет 500 сущностей SQL-ом; поисковые тесты подменяют `config.search_index_dir` на временную папку. Пользователи — dev login (`user`, `author`, `admin`).
Другие части: [[Тесты — social (рецензии, оценки, личное)]], [[Тесты — social (профиль, подписки, комментарии)]].

## Покрытие по эндпоинтам/темам

### CRUD коллекций и видимость
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `create_and_get_collection` | POST → 201, trim, пустое описание → null, `is_public=true` по умолчанию, `owner`; GET равен ответу создания; 400: пустой/201-символьный title, описание 2001, лишнее поле, `{}`; 401; нет → 404; не-UUID → 400 | [[Social — API#Коллекции\|POST /collections, GET /collections/{id}]] |
| `private_collections_are_visible_only_to_owner` | Приватная: владельцу 200, гостю и чужому 404; `/users/{u}/collections` владельцу обе, остальным публичная; лента и «где есть сущность» без приватных даже для владельца; битый токен → 401, а не гость; нет пользователя → 404 | [[Social — API#Коллекции\|GET /users/{username}/collections, GET /collections, GET /entities/{slug}/collections]] |
| `public_collections_and_entity_collections` | Лента новые сверху, пагинация, `items_count`, `owner`; коллекции с сущностью; пусто → total 0; нет сущности → 404 | [[Social — API#Коллекции\|GET /collections, GET /entities/{slug}/collections]] |
| `update_collection` | PATCH частичный, `null` очищает описание, `is_public`; чужая приватная → 404, чужая публичная → 403; 401; 400 на пустой title / не-bool; нет → 404 | [[Social — API#Коллекции\|PATCH /collections/{id}]] |
| `delete_collection` | Чужой → 403; 401; владелец → 204; затем GET/DELETE → 404; пропадает из «где есть сущность» | [[Social — API#Коллекции\|DELETE /collections/{id}]] |

### Пункты, порядок, превью
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `collection_items` | PUT без `position` → в конец (0,1,2), 201, trim заметки, тело необязательно; повторный PUT → 200, позиция меняется, отсутствующая заметка не трогается, `null` очищает; порядок в детали; DELETE → 204, повтор → 404; заметка 1001 → 400; нет сущности → 404; чужой PUT/DELETE → 403; 401; нет коллекции → 404 | [[Social — API#Коллекции\|PUT/DELETE /collections/{id}/items/{slug}]] |
| `collection_items_limit` | При 500 пунктах новый → 400 `collection already has 500 items`; правка существующего — можно | то же, [[Social — API#Лимиты валидации\|лимиты]] |
| `reorder_collection_items` | PUT списком → позиции 0..n по порядку; 400: не все пункты, дубль, чужой slug, лишний; чужой → 403; 401 | [[Social — API#Коллекции\|PUT /collections/{id}/items]] |
| `collections_have_preview_and_contains` | `preview` — первые 4 по порядку (с `release_date`), пустая → `[]`, без `contains` по умолчанию; после перестановки превью в детали меняется; `?contains=slug` → true/false, в т.ч. у приватной; неизвестный slug → 404 | [[Social — API#Коллекции\|GET /users/{username}/collections?contains=]] |

### Лайки и обсуждение
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `collection_likes` | Счётчики и `mine` прямо в детали и ленте (гостю `mine=null`); другой голос переставляет; снятие идемпотентно; value 2 → 400 `validation`; 401; чужая приватная → 404 | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /collections/{id}/like]] |
| `collection_comments` | Старые сверху, ответы плоско с `parent_id`, ответ на ответ → к корню; пагинация; `comments_count`, `comments_locked`; 400 с `field` (body пустой/2001, чужой parent); 401; приватная: гостю и чужому 404, владельцу 200; чужой DELETE → 403, корень с ответами → 204; admin-удаление (403 не admin); закрытое обсуждение: 403 `comments_locked`, читать можно, admin пишет, открывает `PATCH /admin/collections`; лимит 5/мин → 429 | [[Social — API#Коллекции\|GET/POST /collections/{id}/comments, DELETE /collection-comments/{id}]], [[Social — API#Модерация\|DELETE /admin/collection-comments/{id}]] |

### Особые подборки (редакция)
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `admin_features_collections` | Пусто → `[]`; 401 / 403 (PUT и DELETE); приватная → 400; нет → 404; без тела — в конец (`featured_position` 0,1), `position:-1` — в начало; `is_featured` в детали; владелец не может сделать особую приватной (400); снятие идемпотентно (204) | [[Social — API#Модерация\|PUT/DELETE /admin/collections/{id}/featured]], [[Social — API#Коллекции\|GET /collections/featured]] |
| `featured_collection_slugs` | Транслит названия → slug, коллизия `-2`; повторный PUT не меняет slug; 400 `validation` на `ab`, `Top`, `a--b`, служебные `featured`/`by-slug`, UUID; занятый → 409 `conflict`; `by-slug` → деталь, неизвестный → 404; смена → старый даёт `redirect_slug`, свой бывший можно вернуть, чужому — 409; снятие → `redirect_id`; удалённая коллекция держит slug навсегда (404 + 409) | [[Social — API#Коллекции\|GET /collections/by-slug/{slug}]], [[Social — лента и подборки#Коллекции\|подборки]] |
| `featured_collection_style_overviews_and_admin_items` | `wallpaper_url`/`cover_url`/`theme`: установка, отсутствующее не меняется, `null` сбрасывает; 400 с `field` (http, >2048, регистр, длина темы, slug); приватная → 400 `collection_private`; `overview` сущностей без HTML (одним запросом), нет → null; админ правит состав особой (403 не admin, 201/200/204/404), обычной → 400 `not_featured`; снятие сбрасывает оформление | [[Social — API#Модерация\|PUT /admin/collections/{id}/featured, PUT/DELETE /admin/collections/{id}/items/{slug}]] |
| `featured_collection_page_style` | Значения по умолчанию `wallpaper_mode/dim/blur/effects/accent_color`; установка, `accent_color` в нижнем регистре; частичное изменение, `null` → по умолчанию; 11 случаев 400 с `field` (в т.ч. неверный тип); отклонённый запрос ничего не меняет; снятие → по умолчанию | [[Social — API#Модерация\|PUT /admin/collections/{id}/featured]] |
| `admin_edits_collection_and_header_mode` | PATCH admin: 403 не admin, правка title/description, `null` очищает, 400 с `field`, `is_public` → 400, нет → 404; `header_mode` по умолчанию `styled`, `plain`/`none`, отсутствие не меняет, 400 на `hero`/число, `null` → `styled`, сброс при снятии; DELETE admin на том же пути → 204, затем 404 | [[Social — API#Модерация\|PATCH/DELETE /admin/collections/{id}]] |
| `related_collections` | Пусто; 403 не admin; добавление в конец и на позицию, существующая связь не двигается; связь направленная; гостю тот же порядок, поле `related` в детали; DELETE идемпотентен, позиции подряд; замена списком; 400 с `field`: сама на себя, дубль, >12, приватная → `collection_private`; 404 (связь, основная, GET related); лимит 12; приватная скрывается и возвращается, удалённая уходит каскадом | [[Social — API#Модерация\|PUT /admin/collections/{id}/related(/{related_id})]], [[Social — API#Коллекции\|GET /collections/{id}/related]] |

### Модерация и админ-поиск
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `admin_deletes_reviews_and_collections` | Для рецензии и коллекции: 401, 403 для `user` и `author`, admin → 204, повтор → 404; данные реально удалены | [[Social — API#Модерация\|DELETE /admin/reviews/{id}, DELETE /admin/collections/{id}]] |
| `admin_searches_collections` | Подстрока без регистра, точное совпадение первым, начинающиеся выше; фильтры `public`/`featured`; `%` буквально; приватные видны; `limit`; `q` 201 → 400 `field=q`; 403 / 401 | [[Social — API#Модерация\|GET /admin/collections?q=]] |

### Поиск Tantivy
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `collections_search` | `collection_search::fill` индексирует только публичные; опечатка (`космас`), поиск по описанию; смена `is_public` сразу отражается в индексе; особая (редакции) исключена из ленты и поиска, после снятия — возвращается | [[Social — API#Коллекции\|GET /collections?q=]], [[Catalog — поиск (Tantivy)]] |
| `collections_index_is_rebuilt_only_by_admin` | Старт только проверяет индекс (`check`); 401 / 403; admin → 200 `{collections, elapsed_ms}`, после перестройки ищется; без `SEARCH_INDEX_DIR` → 503 | [[Social — API#Модерация\|POST /admin/collections/index/rebuild]] |

## Тестовые данные
### Общая инфраструктура сюиты
- `#[sqlx::test(fixtures(path = "fixtures", scripts("catalog")))]` — чистая БД на тест + `app/tests/fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book, 1965), `dune-2021` (movie, 2021), `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты, юникод «100% без даты»); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody` (без работ); `entity_credits` (режиссёр/актёр/автор).
- `Ctx::new(pool)` — `Config::from_env()` + `dev_login = true`, `test_utils::state_with_config`; каждый запрос собирает `nexus::build_app` заново. `Ctx::expect(status, …)` для любой ошибки проверяет форму `{"error","code"}`.
- Пользователи — `POST /api/v1/auth/dev/login {login: "<name>@example.com", role}` → `access_token`, `username`; роли `user` / `author` / `admin`. Хелперы `items()`, `pluck()`, `pluck_items()` — выборка полей из `Page`.
- Хелперы этой части: `collection_items_limit` — SQL `INSERT INTO entities` 500 штук + `INSERT INTO collection_items` (позиции 0..499); студий и фейков нет.
- Временные каталоги индексов: `collections_search` и `collections_index_is_rebuilt_only_by_admin` — `std::env::temp_dir()/nexus-coll-<uuid>` в `config.search_index_dir`; без каталога → 503. `collection_search::fill` вызывается напрямую.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| `create_and_get_collection` | title `""` / 201 символ, description 2001, лишнее поле, `{}`, не-UUID id | 400; `is_public=true` по умолчанию |
| `collection_items` | note 1001, PUT без тела, `note: null` | 400 / 201 в конец / очистка |
| `reorder_collection_items` | неполный список, дубль, чужой slug, лишний | 400 |
| `featured_collection_slugs` | `ab`, `Top`, `a--b`, `featured`, `by-slug`, UUID, занятый | 400 `validation` / 409 `conflict`; транслит кириллицы, `-2` |
| `featured_collection_style_…` | `http://…`, URL >2048, тема в верхнем регистре | 400 с `field` |
| `featured_collection_page_style` | 11 невалидных полей (типы, диапазоны `dim/blur`, `accent_color`) | 400, состояние не меняется |
| `related_collections` | связь на себя, дубль, 13 штук, приватная | 400 (`collection_private`) |
| `collection_comments` | 6 комментариев за минуту | 429 |
| `admin_searches_collections` | `q` с `%`, 201 символ | буквально / 400 `field=q` |
| `collections_search` | опечатка `космас` | находит |

## Что ещё покрыть
| Приоритет | Будущий тест | Что проверить | Эндпоинт |
|---|---|---|---|
| P1 | `collection_isr_republish_on_change` | `isr::republish(collection_paths(before, after))` при создании/правке/снятии особой и смене slug (старый и новый путь); нет вызова при 400/403 | `PATCH /collections/{id}`, `PUT/DELETE /admin/collections/{id}/featured` |
| P1 | `private_collection_items_foreign_404` | PUT/DELETE/reorder пунктов чужой приватной → 404 (не 403 — не раскрывать существование) | `PUT/DELETE /collections/{id}/items/{slug}`, `PUT /collections/{id}/items` |
| P1 | `featured_slug_concurrent_conflict` | Две параллельные установки одинакового slug → один 200, один 409, без 500 (уникальный индекс) | `PUT /admin/collections/{id}/featured` |
| P1 | `collection_items_limit_race` | 499 пунктов + 5 параллельных PUT → итог ≤500 | `PUT /collections/{id}/items/{slug}` |
| P1 | `featured_list_excludes_private_and_deleted` | Особая, ставшая приватной через admin/удалённая, не в `/collections/featured` и `by-slug` → 404 | `GET /collections/featured`, `/collections/by-slug/{slug}` |
| P2 | `collection_comments_lock_by_non_owner` | `comments_locked` чужим через PATCH → 403 | `PATCH /collections/{id}` |
| P2 | `collection_comment_delete_unauthorized` | DELETE без токена → 401; admin-удаление несуществующего → 404 | `DELETE /collection-comments/{id}`, `/admin/collection-comments/{id}` |
| P2 | `collections_search_pagination_and_long_q` | `q` > лимита → 400, `limit/offset` и `total` | `GET /collections?q=` |
| P2 | `collections_pagination_edges` | `limit=0/101` → 400, большой offset → пусто | `GET /collections`, `/users/{u}/collections`, `/entities/{slug}/collections` |
| P2 | `collection_updated_at_trigger` | `updated_at` меняется на PUT пункта/reorder/PATCH, не меняется на лайк/комментарий | БД `collections` |
| P2 | `collection_delete_cascades` | Удаление чистит items, likes, comments, links, slug-историю держит; индекс Tantivy без неё | `DELETE /collections/{id}` |
| P2 | `entity_delete_removes_from_collections` | Удаление сущности каскадом из `collection_items`, `items_count` и `preview` пересчитаны | `GET /collections/{id}` |
| P2 | `collection_title_unicode_and_slug_translit` | Эмодзи/ё/CJK в title: лимит 200 символов, slug не пуст (fallback) | `POST /collections`, featured |
| P2 | `collection_likes_concurrent` | Параллельные like/dislike одного пользователя → одна строка, верные счётчики | `PUT /collections/{id}/like` |
| P3 | `rebuild_index_doc_sync` | Сверить синхронный ответ `{collections, elapsed_ms}` с докой («в фоне») | `POST /admin/collections/index/rebuild` |
| P3 | `featured_style_table_test` | Слить три теста оформления в табличный (поле → валидное/невалидное/null/снятие) | `PUT /admin/collections/{id}/featured` |
| P3 | `admin_search_unicode_case` | Регистронезависимость для кириллицы (`ДЮНА` = `дюна`) | `GET /admin/collections?q=` |

Итого: P1 — 5, P2 — 9, P3 — 3.

### Нагрузочные сценарии
Сервер 2 ГБ / 2 ядра, без Redis; Tantivy делит память с процессом.
- `GET /collections` (лента) — k6 50 RPS, 5 мин; p95 < 120 мс.
- `GET /collections?q=` (Tantivy) — oha 80 RPS, 60 с, случайные запросы с опечатками; p95 < 80 мс, RSS процесса < 400 МБ.
- `GET /collections/{id}` с 500 пунктами (`overview` через `EntityDirectory` одним запросом, `related`) — 30 RPS; p95 < 250 мс.
- `GET /collections/featured` и `by-slug` — 100 RPS (ISR снимает часть нагрузки, проверяем холодный путь); p95 < 60 мс.
- `POST /admin/collections/index/rebuild` во время 50 RPS поиска — p95 поиска не растёт > 2×, нет ошибок на свопе.
- `POST /collections/{id}/comments` — 30 VU: корректные 429, 0 × 5xx.

## Оценка
- **Нужны:** все 21; это самая насыщенная логикой часть модуля (особые подборки, slug-история, оформление). Особо ценные: `featured_collection_slugs` (редиректы и «вечные» slug — легко сломать SEO), `collection_comments` (права + 429), `related_collections`.
- **Дублирование:** `featured_collection_style_overviews_and_admin_items`, `featured_collection_page_style`, `admin_edits_collection_and_header_mode` — три теста по одному эндпоинту `PUT .../featured`, частично повторяют сценарий «не передано — не меняется / null — сброс / снятие сбрасывает». Можно слить в один табличный тест по полям оформления. Тест №1 к тому же смешивает три темы (оформление, `overview`, админский состав) — стоит разделить.
- **Устаревшее/хрупкое:** поисковые тесты пишут индекс в `temp_dir` — по памяти проекта тесты переиндексации флейкают при параллельных сюитах; здесь каталог уникальный (UUID), риск ниже. Упоминаний Meili/Redis нет.
- **Дыры:**
  - События коллекций (создание, правка, особые — ISR подборок, см. [[Social — лента и подборки#Статика подборок (ISR, 2026-11-28)]]) не проверены ни одним тестом.
  - `GET /collections/featured` — нет проверки, что приватная/удалённая особая не попадает; `GET /collections?q=` — нет пагинации и 400 на длинный `q`.
  - `PATCH /collections/{id}` с `comments_locked` чужим (403) не проверен; `PUT /collections/{id}/items` на чужую приватную (404 vs 403).
  - `DELETE /collection-comments/{id}` без токена (401), `/admin/collection-comments` несуществующий (404).
  - `POST /admin/collections/index/rebuild` в доке — «в фоне», а тест ждёт синхронный 200 с `elapsed_ms` — сверить доку.
  - Лимит заметки `≤500` «пунктов» из [[Social — API#Лимиты валидации|лимитов]] не проверен (проверен только 1000 у пункта).
- **Кандидаты на нагрузку:** `GET /collections` и `GET /collections?q=` (Tantivy), `GET /collections/{id}` (деталь с `items`, `overview` из справочника, `related`), `GET /collections/featured` и `by-slug` (главная/ISR), `POST /collections/{id}/comments` (проверка 429 под нагрузкой).
