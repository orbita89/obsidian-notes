---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/social.rs
---
# Тесты — social (рецензии, оценки, личное)

Первая часть сюиты `app/tests/social.rs` (всего 60 тестов, ~5700 строк): рецензии и оценки, голоса и комментарии к рецензиям, реакции и лайки произведений, отметки, заметки, пометки в читалке, оценки/реакции людей, снимок «моего», события, границы модулей, удаление аккаунта. **30 тестов.**
Запуск: `make test-one T=social` (один тест — `make test-one T=social F=<имя>`).
Фикстуры: `fixtures/catalog.sql` (сущности `dune-2021`, `dune-novel`, `dune-part-two-2024`, `witcher-3`, `no-date`, человек `denis-villeneuve`); пользователи — через `POST /api/v1/auth/dev/login` (`config.dev_login = true`). Хелпер `entity_released_in()` вставляет сущность с датой выхода в будущем. Фейк `FakeEntities` (подмена `state.entities`).
Остальные части: [[Тесты — social (профиль, подписки, комментарии)]], [[Тесты — social (коллекции и модерация)]].

## Покрытие по эндпоинтам/темам

### Рецензии
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `put_review_creates_then_replaces` | 1-й PUT → 201, `body` обрезается по краям, в ответе `author`, `entity` (slug/title/kind/release_date), `is_spoiler=false`; 2-й PUT → 200, тот же `id`, замена целиком (`body` → null); GET своей → 200; нет рецензии на другую сущность → 404 | [[Social — API#Рецензии и оценки\|GET/PUT /entities/{slug}/review]] |
| `review_spoiler_flag` | `is_spoiler=true` сохраняется и виден в публичном списке; PUT без поля снимает флаг; `is_spoiler: "yes"` → 400 | [[Social — API#Рецензии и оценки\|PUT /entities/{slug}/review]] |
| `reviews_open_after_release` | Невышедшее (дата +365 дн.) → 409 `not_released` и для оценки, и для текста; вышедшее сегодня и без даты — можно; рецензию, вставленную до переноса премьеры, DELETE удаляет (204) | [[Social — API#Рецензии и оценки\|PUT/DELETE /entities/{slug}/review]] |
| `put_review_validates` | 400 на rating 0/11/строку, пустое тело `{}`, пробельный body, body 10 001 символ, лишнее поле; ровно 10 000 — OK; неизвестный slug → 404; без токена GET/PUT/DELETE → 401 | [[Social — API#Рецензии и оценки\|/entities/{slug}/review]], [[Social — API#Лимиты валидации\|лимиты]] |
| `delete_own_review` | DELETE → 204, повторно → 404, GET → 404; чужая рецензия не тронута — сводка `count=1, average=3.0` | [[Social — API#Рецензии и оценки\|DELETE /entities/{slug}/review]] |
| `entity_reviews_list` | По умолчанию только с текстом, новые сверху; `all=true` — с оценками без текста; `sort=rating_desc/asc` (без оценки — в конце); `limit/offset` и поля `Page`; пустой список для другой сущности; `sort=best` → 400; нет сущности → 404 | [[Social — API#Рецензии и оценки\|GET /entities/{slug}/reviews]] |
| `rating_summary` | Точная форма пустой сводки (`average null`, `distribution[10]`, `reactions`, `reaction_items`, `likes_count`, `chat_messages(_24h)`, `threads_count`); среднее 8.7 с округлением, рецензия без оценки не считается; нет сущности → 404 | [[Social — API#Рецензии и оценки\|GET /entities/{slug}/rating]] |
| `user_reviews_list` | Все рецензии пользователя (вкл. без текста), новые сверху, `entity.kind`; username без учёта регистра; нет пользователя → 404; заблокированный (`is_active=false`) → 404, но его рецензии остаются в списке сущности | [[Social — API#Рецензии и оценки\|GET /users/{username}/reviews]] |

### Оценки в каталоге
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `ratings_in_batch` | Пачка средних по slug: дубли и пробелы схлопываются, неизвестный slug пропускается, без оценок → `average null, count 0`; 400 на пустой/`,,`/отсутствующий параметр и >100 slug | [[Social — API#Рецензии и оценки\|GET /ratings?slugs=]] |
| `catalog_sorts_by_ratings_from_social` | Оценки social попадают в сортировки каталога (`sort=popular`, `rating`, `new`) через `state.ratings`; удаление единственной оценки отправляет сущность в конец; запись в обход API догоняет `social::ratings::sync_all`; `sort=best` → 400 | [[Catalog — API#Сущности\|GET /catalog/entities?sort=]], [[Catalog — API#Рейтинги и сортировки\|рейтинги]] |

### Голоса за рецензии
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `review_votes_count_and_change` | Ответ `{likes_count, dislikes_count, value}`; повтор того же голоса не меняет, другой переносит; счётчики в публичном списке без `my_vote`; `votes/mine` → `{review_id: -1}` / `{}`; голос не меняет `updated_at` рецензии; DELETE → 200 `value:null`, повторный тоже 200; удаление рецензии каскадом чистит `review_votes` (проверка в БД) | [[Social — API#Рецензии и оценки\|PUT/DELETE /reviews/{id}/vote]], [[Social — API#Рецензии и оценки\|GET /entities/{slug}/votes/mine]] |
| `review_votes_errors` | За свою → 403 `own_review`; value 0/2/пусто/строка → 400; без токена PUT/DELETE/votes/mine → 401; нет рецензии → 404; нет сущности у votes/mine → 404 | то же |

### Комментарии к рецензиям
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `review_comments_flow` | POST → 201, trim; событие `review.commented` в канал `Entity` с `comment_id`, `review_id`; автор рецензии тоже может ответить; список старые сверху, пагинация; `comments_count` в рецензии, `updated_at` не меняется; чужой DELETE → 403, свой → 204 (+ событие `review.comment_deleted`), повторный → 404; `/admin/review-comments` не admin → 403, admin → 204; удаление рецензии каскадом чистит `review_comments`, список → 404 | [[Social — API#Рецензии и оценки\|GET/POST /reviews/{id}/comments]], [[Social — API#Рецензии и оценки\|DELETE /review-comments/{id}]], [[Social — API#Модерация\|DELETE /admin/review-comments/{id}]], [[Social — события и зависимости#События (`events.rs`)\|события]] |
| `review_comments_errors` | 400 `validation`: пробелы, 2001 символ, пусто, лишнее поле; 2000 — OK; без токена POST/DELETE → 401; нет рецензии GET/POST → 404; к оценке без текста → 409 `review_without_text` | то же |

### Реакции и «нравится» у произведения
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `reactions_any_emoji_several_per_viewer` | Любой эмодзи, несколько разных от одного, повтор идемпотентен (204); свои — в `/users/me/state` в порядке появления; `reaction_items` по убыванию, при равенстве — раньше появившаяся; старое поле `reactions` (fire/sad/think/bored); DELETE с телом — одну (идемпотентно), без тела — все свои | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /entities/{slug}/reaction]], [[Social — API#Рецензии и оценки\|GET /entities/{slug}/rating]] |
| `reactions_errors` | Не эмодзи (`love`, пусто, два эмодзи, `<b>`, `1`) → 400 `bad_emoji`; неверная форма тела → 400; без токена → 401; нет сущности → 404; невышедшее → 409 `not_released` | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /entities/{slug}/reaction]] |
| `reactions_limit_distinct_emoji` | 30 разных эмодзи на сущность, 31-й → 409 `reaction_limit`; уже существующий эмодзи принимается | то же |
| `entity_likes` | PUT/DELETE идемпотентны (204); `likes_count` в сводке, `liked` в снимке «моего»; после снятия запись в снимке исчезает; невышедшее лайкать можно; 401 / 404 | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /entities/{slug}/like]] |

### Личное: отметки, заметки, пометки в читалке
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `marks_are_exclusive_and_private` | Нет отметки → 404; PUT → 200 `{kind}`; `done` вытесняет `later` и встаёт сверху; список с фильтром `kind`, пагинация, `entity.release_date`; чужие отметки не видны; DELETE идемпотентен | [[Social — API#Личное\|GET/PUT/DELETE /entities/{slug}/mark]], [[Social — API#Личное\|GET /users/me/marks]] |
| `marks_errors` | Неверный/пустой `kind` → 400; без токена → 401; нет сущности → 404; `/users/me/marks` без токена → 401, `kind=soon` → 400 | то же |
| `book_annotations_are_private` | Пометки только у книг (фильм → 404); 401 без входа; закладка → 201, повтор → та же запись; highlight без текста / цвет 7 → 400; список по порядку в книге (`fraction`); чужие не видны; PATCH цвета/заметки, чужую → 404; `/users/me/annotations` с фильтром `kind`; DELETE чужой → 404, своей → 204 | [[Social — API#Пометки в читалке книг\|/books/{slug}/annotations, /annotations/{id}, /users/me/annotations]] |
| `notes_are_private_and_replaceable` | Нет → 404; PUT → 200, повторный заменяет (тот же id, trim); заметки не попадают в рецензии/сводку/рецензии профиля; `/users/me/notes` новые сверху, без чужих; `notes` в `/users/{u}/stats` только владельцу (admin — null); DELETE → 204, повтор → 404; заметка bob цела | [[Social — API#Личное\|GET/PUT/DELETE /entities/{slug}/note]], [[Social — API#Личное\|GET /users/me/notes]] |
| `notes_errors` | Пробелы / 10 001 символ / пусто → 400; 401; нет сущности → 404; `/users/{username}/notes` не маршрут → 404 | то же |
| `person_notes_are_private_and_listed` | То же для людей: замена, приватность, `/users/me/notes?kind=person` отдельно от работ, `kind=x` → 400, 400/401/404, DELETE 204 → 404 | [[Social — API#Личное\|/people/{slug}/note]] |

### Люди: оценки и реакции
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `person_ratings_and_summary_in_card` | 401 / 400 (11) / 404; PUT → 200 `{average,count}`, повтор — правка; среднее видно в карточке каталога `/catalog/people/{slug}` (`rating`, `entity_ratings`); DELETE → 200 с новой сводкой | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /people/{slug}/rating]], [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /catalog/people/{slug}]] |
| `person_reactions_in_card_and_state` | 401 / 400 / 404; PUT → 200 `{items:[{emoji,count,mine}]}`; счётчики в карточке человека, свои — в снимке «моего»; DELETE с телом снимает одну | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /people/{slug}/reaction]] |

### Снимок «моего», события, границы, удаление аккаунта
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `my_state_snapshot_with_etag` | 401; пустой снимок; после отметки/лайка/интереса/лайка, оценки и заметки человека — точная форма `entities`/`people`; `ETag = "s{version}"`, `If-None-Match` → 304 без тела; любая правка → новая версия; рецензия без оценки → флаг `review`; пометка в книге → флаг `annotations` | [[Social — API#Личное\|GET /users/me/state]] |
| `reviews_publish_events` | `review.created` (канал `Entity`, data `review_id`, `entity_id`, `author_id`), `review.updated`, `review.deleted` — в т.ч. при админском удалении | [[Social — события и зависимости#События (`events.rs`)\|события]], [[События (EventBus)]] |
| `social_reads_entities_through_directory` | С фейковым `EntityDirectory` social берёт название/дату из справочника, а не из `entities`; slug, неизвестный справочнику, → 404 | [[Social — события и зависимости#Зависимости (справочники `shared::directory`)\|справочники]] |
| `deleted_user_data_is_erased` | `shared::directory::erase_user_data`: стираются `entity_likes`, `entity_marks`, `user_likes` (в обе стороны), оценки без текста; рецензия с текстом остаётся; сводка сущности пересчитана (`count=0`) | ⚠ нет в доке (функция, не эндпоинт; см. [[Auth#Профиль]]) |

## Тестовые данные
### Общая инфраструктура сюиты
- `#[sqlx::test(fixtures(path = "fixtures", scripts("catalog")))]` — чистая БД на тест + `app/tests/fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book, 1965), `dune-2021` (movie, 2021), `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты, юникод «100% без даты»); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody` (без работ); `entity_credits` (режиссёр/актёр/автор).
- `Ctx::new(pool)` — `Config::from_env()` + `dev_login = true`, `test_utils::state_with_config`; каждый запрос собирает `nexus::build_app` заново. `Ctx::expect(status, …)` для любой ошибки проверяет форму `{"error","code"}`.
- Пользователи — `POST /api/v1/auth/dev/login {login: "<name>@example.com", role}` → `access_token`, `username`; роли `user` / `author` / `admin`. Хелперы `items()`, `pluck()`, `pluck_items()` — выборка полей из `Page`.
- Хелперы этой части: `entity_released_in(pool, slug, days)` — INSERT сущности с датой выхода +N дней (невышедшее); прямые `INSERT INTO reviews (user_id, entity_id, rating)` — оценка «до переноса премьеры» и запись в обход API для `social::ratings::sync_all`.
- Фейки: `FakeEntities` (`state.entities = Arc::new(...)`) — знает только slug `renamed` → `EntityRef` «Дюны», `by_ids`/`by_slugs`/`kind_counts` только по её id. Внешних сервисов и временных индексов нет; события ловятся подпиской на `state.events`.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| `put_review_validates` | `rating` 0 / 11 / `"5"`; `{}`; body `"   "`; body 10 000 и 10 001 символ; лишнее поле | 400, ровно 10 000 — 200/201 |
| `put_review_creates_then_replaces` | `{rating, body: "  текст  "}` → затем без body | 201 → 200, тот же `id`, trim, `body: null` |
| `reviews_open_after_release` | сущность +365 дн., `no-date`, сегодня | 409 `not_released` / 201 |
| `ratings_in_batch` | `?slugs=a,,a, b`, пусто, `,,`, 101 slug | дедуп; 400 на пусто/>100 |
| `review_comments_errors` | body пробелы / 2000 / 2001 / пусто | 400 `validation`; 2000 — 201; к оценке без текста 409 |
| `reactions_errors` | `love`, `""`, два эмодзи, `<b>`, `1` | 400 `bad_emoji` |
| `reactions_limit_distinct_emoji` | 30 разных эмодзи, затем 31-й | 409 `reaction_limit` |
| `book_annotations_are_private` | highlight без `text`, цвет 7, фильм вместо книги | 400 / 404 |
| `my_state_snapshot_with_etag` | `If-None-Match: "s{version}"` | 304 без тела; после правки новый ETag |
| `review_votes_errors` | value 0 / 2 / пусто / строка; голос за свою | 400 / 403 `own_review` |

В БД проверяются: каскад `review_votes` и `review_comments` после удаления рецензии, `updated_at` рецензии не меняется при голосе/комментарии, `erase_user_data` (`entity_likes`, `entity_marks`, `user_likes`, оценки без текста).

## Что ещё покрыть
| Приоритет | Будущий тест | Что проверить | Эндпоинт |
|---|---|---|---|
| P1 | `review_events_not_published_on_error` | При 400/404/409 `not_released` в `state.events` нет `review.*`; при успехе событие после commit, data только id (нет `body`, `rating`) | `PUT/DELETE /entities/{slug}/review` |
| P1 | `review_put_concurrent_creates_single_row` | 2 параллельных первых PUT одного пользователя → одна строка (уникальный индекс), один 201 + один 200, без 500 | `PUT /entities/{slug}/review` |
| P1 | `reactions_limit_race` | 10 параллельных PUT разных эмодзи при 25 существующих → итог ≤30 | `PUT /entities/{slug}/reaction` |
| P1 | `annotations_foreign_update_delete_unauthorized` | PATCH/DELETE без токена → 401, чужая → 404 (не 403, не утечка существования) | `PATCH/DELETE /annotations/{id}` |
| P1 | `review_comment_strict_deleted_event` | Заменить `while let` на строгую проверку `review.comment_deleted` (data: `comment_id`, `review_id`) | `DELETE /review-comments/{id}` |
| P2 | `entity_reacted_event_data_ids_only` | `entity.reacted` на PUT и DELETE, канал `Entity`, нет emoji/counts; при 409 `reaction_limit` — нет события | `PUT/DELETE /entities/{slug}/reaction` |
| P2 | `person_rating_triggers_isr` | `isr::republish(["/people/{slug}"])` после PUT/DELETE, не при 400 | `PUT/DELETE /people/{slug}/rating` |
| P2 | `person_reactions_limit_and_delete_all` | 31-й эмодзи у человека → 409; DELETE без тела снимает все свои | `/people/{slug}/reaction` |
| P2 | `annotations_length_limits` | `cfi`/`text` 2000 → OK, 2001 → 400; PATCH с цветом 7 → 400; `kind=x` у `/users/me/annotations` → 400 | `/books/{slug}/annotations`, `/annotations/{id}` |
| P2 | `reviews_pagination_edges` | `limit=0`, `101` → 400; `limit=100` ok; `offset` за концом → пустые `items`, верный `total` | `GET /entities/{slug}/reviews`, `/users/{u}/reviews`, `/users/me/marks`, `/users/me/notes` |
| P2 | `review_body_unicode` | Эмодзи/комбинированные символы: лимит 10 000 считается в символах, не байтах; trim не режет NBSP-внутри | `PUT /entities/{slug}/review` |
| P2 | `rating_summary_after_user_erase_and_cascade` | Удаление сущности каскадом чистит reviews/marks/notes/likes; сводка/state не падают | `GET /entities/{slug}/rating`, `/users/me/state` |
| P2 | `vote_on_deleted_review` | Голос/комментарий к только что удалённой рецензии → 404, без FK-500 | `PUT /reviews/{id}/vote` |
| P2 | `my_state_etag_changes_on_review_and_reaction` | ETag меняется от реакции, удаления рецензии, удаления заметки; `If-None-Match` чужой версии → 200 | `GET /users/me/state` |
| P3 | `votes_mine_many_reviews` | Карта `votes/mine` при 50 рецензиях — все голоса, один запрос | `GET /entities/{slug}/votes/mine` |
| P3 | `personal_endpoints_auth_table` | Табличный тест: все личные эндпоинты без токена → 401, неизвестный slug → 404 (замена повторов в `*_errors`) | marks/notes/likes/reaction |
| P3 | `legacy_reactions_field_removed` | Подготовить тест на удаление старого `reactions {fire,…}` | `GET /entities/{slug}/rating` |

Итого: P1 — 5, P2 — 9, P3 — 3.

### Нагрузочные сценарии
Сервер 2 ГБ / 2 ядра, без Redis — цели скромные, пул PG мал; гонять `oha`/`k6` с отдельной машины.
- `GET /ratings?slugs=` (100 slug) — k6 constant-arrival 50 RPS, 5 мин; p95 < 150 мс, 0 % 5xx.
- `GET /entities/{slug}/rating` + `/reviews?sort=rating_desc` — oha 100 RPS, 60 с; p95 < 100 мс.
- `GET /users/me/state` с `If-None-Match` — 200 VU, 80 % ответов 304; p95 < 50 мс, доля 304 ≥ 75 %.
- `PUT /entities/{slug}/reaction` — 50 VU одновременно на одну сущность, 30 с; 0 × 500, итоговое число эмодзи ≤ 30, p95 < 200 мс.
- `PUT /entities/{slug}/review` — 20 RPS записи, проверка, что пересчёт `state.ratings` не блокирует чтения (p95 чтений не растёт > 2×).

## Оценка
- **Нужны:** все 30 — проверяют реальное поведение (права, валидацию, приватность, побочные эффекты в БД). Особо ценные: `reviews_open_after_release`, `catalog_sorts_by_ratings_from_social` (стык social↔catalog через `state.ratings`), `my_state_snapshot_with_etag` (ETag/304 — горячий путь фронта), `deleted_user_data_is_erased`, `social_reads_entities_through_directory` (страж границ модулей).
- **Пересечения (не критично):** `notes_errors` и блок ошибок в `person_notes_are_private_and_listed` почти одинаковы; 401/404-циклы повторяются в `marks_errors`, `notes_errors`, `entity_likes`, `reactions_errors` — можно вынести в общий табличный тест «все личные эндпоинты: 401 без токена, 404 на неизвестный slug».
- **Устаревшее:** в `rating_summary` и `reactions_any_emoji_several_per_viewer` проверяется старое поле `reactions {fire,sad,think,bored}` — помечено в коде как совместимость; при удалении поля тесты придётся править. Упоминаний Meili/Redis нет.
- **Дыры:**
  - Реакции: нет теста лимита 30 для людей (`/people/{slug}/reaction`) и 409 `not_released` у людей неприменим — ок; DELETE реакции человека без тела не проверен.
  - Пометки в читалке: нет проверки лимитов `cfi`/`text` ≤2000, PATCH с неверным цветом, неверный `kind` в `/users/me/annotations`, 401 у PATCH/DELETE, пагинации.
  - Голоса: событие при голосовании не проверено (если публикуется); `PUT /reviews/{id}/vote` на удалённую рецензию в процессе — нет.
  - `review_comments_flow` проверяет событие `review.comment_deleted` нестрого (`while let` — тест пройдёт, даже если события нет).
  - Нет проверки событий для лайков/реакций/отметок (если есть по [[Social — события и зависимости#События (`events.rs`)|events.rs]]).
  - `GET /entities/{slug}/votes/mine` с пагинацией/множеством рецензий — нет.
  - В доке перечислены `GET /entities/{slug}/reactions`, `GET /entities/{slug}/likes`, `GET /people/{slug}/likes`, `/collections/{id}/reaction(s)` — в роутерах `modules/social/src` их **нет** (doc устарела), тестов тоже нет.
- **Кандидаты на нагрузку:** `GET /entities/{slug}/rating` и `GET /ratings?slugs=` (сетки каталога, до 100 slug), `GET /entities/{slug}/reviews` (сортировки по рейтингу), `GET /users/me/state` (каждая страница вошедшего; проверить долю 304), `PUT /entities/{slug}/reaction` (конкурентные реакции + лимит 30 — гонка на проверке лимита).
