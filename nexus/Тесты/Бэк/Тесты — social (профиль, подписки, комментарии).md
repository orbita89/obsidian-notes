---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/social.rs
---
# Тесты — social (профиль, подписки, комментарии)

Вторая часть сюиты `app/tests/social.rs`: подписки, шапка профиля, аналитика профиля, комментарии к произведениям/людям/студиям, лента «Мои комментарии», лайки профилей и людей, карма. **9 тестов.**
Запуск: `make test-one T=social`. Фикстуры: `fixtures/catalog.sql`; `follow_and_unfollow` — пустая БД; `follow_rejects_bad_targets` — `seeds/dev.sql` (пользователь `blocked`). Студия `legendary` вставляется SQL-ом в тесте. Пользователи — dev login.
Другие части: [[Тесты — social (рецензии, оценки, личное)]], [[Тесты — social (коллекции и модерация)]].

## Покрытие по эндпоинтам/темам

### Подписки
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `follow_and_unfollow` | PUT → 204, повтор → 204; списки followers/following новые сверху, поле `since`, `limit`, `total`; отписка идемпотентна | [[Social — API#Подписки\|PUT/DELETE /users/{username}/follow]], [[Social — API#Подписки\|GET /followers · /following]] |
| `follow_rejects_bad_targets` | На себя → 400 `cannot follow yourself`; несуществующий и заблокированный → 404 (и follow, и followers); без токена → 401 | то же |

### Профиль и аналитика
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `social_profile` | Гость: счётчики подписчиков/подписок/рецензий/публичных коллекций, `relation=null`, `bio`, `stats_public`, `registered_at` (из auth через справочник); `journal_count` только владельцу, пока `stats_public=false`; владелец видит приватные коллекции в счётчике; `relation {following, followed_by}` в обе стороны; 404 на неизвестного | [[Social — API#Лайки, реакции, профиль\|GET /users/{username}]] |
| `profile_stats_are_private_until_opened` | `stats`, `ratings`, `marks` чужим и гостю → 403 `stats_private`, admin видит всегда; содержимое stats (ratings count/average/distribution, reviews_with_text, marks, reactions, comments, `by_kind` через справочник каталога); ratings: порядок, `has_text`, `sort=rating_asc`, `sort=unknown` → 400; marks с `kind`; после `stats_public=true` видят все; нет пользователя → 404, а не 403 | [[Social — API#Лайки, реакции, профиль\|GET /users/{username}/stats · /ratings · /marks]] |

### Комментарии к произведениям, людям, студиям
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `comments_on_entities_people_and_studios` | Цели `entity:`/`person:`/`studio:` → 201, trim, тот же `target`; GET по `target`; ответ на ответ → к корню; 400 `validation`: без вида, неизвестный вид, пусто, 2001 символ; родитель от другой цели → 400; неизвестный slug POST/GET → 404; 401; чужой DELETE → 403, свой корень → 204 вместе с ответами, повтор → 404; `/admin/comments` не admin → 403, admin → 204 | [[Social — API#Комментарии к произведениям, людям и студиям\|GET/POST /comments, DELETE /comments/{id}]], [[Social — API#Модерация\|DELETE /admin/comments/{id}]] |
| `user_comments_feed` | Лента из трёх таблиц (comments, review_comments, collection_comments): закрыта по умолчанию (403 `stats_private`), владельцу — 5 записей новые сверху с раскрытой целью (`collection_id`+`title`, `review_id`+`entity`, `studio`, `person`, `entity`); пагинация по общей ленте; удалённый пропадает; после `stats_public` видят все | [[Social — API#Комментарии к произведениям, людям и студиям\|GET /users/{username}/comments]] |

### Лайки профилей и людей, карма
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `user_likes` | PUT идемпотентен (204); `likes_count` и `liked` в шапке (гостю и себе `liked=false`); список лайкнувших новые сверху с `since`; себе → 400 `like_self`; 401; нет пользователя → 404; снятие идемпотентно | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /users/{username}/like, GET /users/{username}/likes]] |
| `user_reputation` | Стартовые 30 и пустые `parts`; `social::reputation::recalculate`: 2 лайка профиля ×2 + лайк рецензии ×1 = 35, дизлайк не уменьшает, строка только у alice; после снятия лайков пересчёт возвращает 30 и удаляет строку (`computed_at=null`) | [[Social — таблицы#`user_reputation` — «карма»\|карма]] (через `GET /users/{username}`) |
| `person_likes_and_given_feed` | Лайк человека идемпотентен, `likes_count`/`liked` в карточке каталога; лента `likes/given` закрыта (403 `stats_private`), владельцу — entity/collection/person новые сверху, `value` у подборки; фильтр `?target=person/entity`; `likes_given` в stats; после DELETE счётчик 0 | [[Social — API#Лайки, реакции, профиль\|PUT/DELETE /people/{slug}/like, GET /users/{username}/likes/given]], [[Catalog — API#Люди, теги, студии, премии, баннеры\|GET /catalog/people/{slug}]] |

## Тестовые данные
### Общая инфраструктура сюиты
- `#[sqlx::test(fixtures(path = "fixtures", scripts("catalog")))]` — чистая БД на тест + `app/tests/fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book, 1965), `dune-2021` (movie, 2021), `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series, без даты, юникод «100% без даты»); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`, `nobody` (без работ); `entity_credits` (режиссёр/актёр/автор).
- `Ctx::new(pool)` — `Config::from_env()` + `dev_login = true`, `test_utils::state_with_config`; каждый запрос собирает `nexus::build_app` заново. `Ctx::expect(status, …)` для любой ошибки проверяет форму `{"error","code"}`.
- Пользователи — `POST /api/v1/auth/dev/login {login: "<name>@example.com", role}` → `access_token`, `username`; роли `user` / `author` / `admin`. Хелперы `items()`, `pluck()`, `pluck_items()` — выборка полей из `Page`.
- Отличия этой части: `follow_and_unfollow` идёт на пустой БД (без фикстур, только пользователи); `follow_rejects_bad_targets` — `seeds/dev.sql` ради пользователя `blocked` (`is_active=false`). Студия `legendary` («Legendary Pictures») вставляется SQL-ом в `comments_on_entities_people_and_studios` и `user_comments_feed`. `user_reputation` вызывает `social::reputation::recalculate` напрямую и читает `user_reputation` в БД. Фейков и внешних сервисов нет.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| `follow_rejects_bad_targets` | follow себя / `nope` / `blocked` / без токена | 400 `cannot follow yourself` / 404 / 404 / 401 |
| `comments_on_entities_people_and_studios` | `target=entity:dune-2021`, `person:…`, `studio:legendary`; `dune-2021` без вида; `foo:x`; body `""` / 2001 символ; `parent_id` другой цели | 201 + trim; 400 `validation`; 404 на неизвестный slug |
| `profile_stats_are_private_until_opened` | `sort=rating_asc` / `sort=unknown`; гость/чужой/admin | 200 / 400; 403 `stats_private` до `stats_public=true` |
| `user_likes` | like себя, неизвестного, повтор | 400 `like_self` / 404 / 204 |
| `user_reputation` | 2 лайка профиля + лайк рецензии + дизлайк | 30 → 35 (×2, ×1, дизлайк 0); после снятия 30, строка удалена |
| `person_likes_and_given_feed` | `?target=person` / `entity` | фильтр ленты, `value` у подборки |

Ответы: `relation {following, followed_by}`, `journal_count`, `registered_at`, `since`, `likes_count`/`liked`, раскрытая цель в `/users/{u}/comments` (`collection_id`+`title`, `review_id`+`entity`, `studio`, `person`).

## Что ещё покрыть
| Приоритет | Будущий тест | Что проверить | Эндпоинт |
|---|---|---|---|
| P1 | `target_comments_rate_limit` | 6-й комментарий за минуту → 429 с `Retry-After` (в utoipa объявлено, тестом не покрыто) | `POST /comments` |
| P1 | `target_comment_events_after_commit` | `comments.rs` публикует события: проверить канал (`Entity`/`Person`), data только id, нет события при 400/404 и при отклонённом 429 | `POST/DELETE /comments` |
| P1 | `blocked_user_hidden_everywhere` | Профиль, `/likes`, `/followers` заблокированного → 404; лайк/подписка на него → 404 | `GET /users/{username}`, `PUT /users/{u}/like` |
| P1 | `delete_comment_unauthorized_and_admin_404` | DELETE без токена → 401; `/admin/comments/{несуществующий}` → 404; `author` → 403 | `DELETE /comments/{id}`, `/admin/comments/{id}` |
| P2 | `follow_concurrent_idempotent` | 10 параллельных PUT follow → одна строка, счётчик подписчиков = 1 | `PUT /users/{u}/follow` |
| P2 | `followers_pagination_edges` | `limit=0/101` → 400, `offset` за концом → пусто + `total`; `/following` неизвестного → 404 | `GET /users/{u}/followers · /following` |
| P2 | `search_users_limits` | `q` пусто/51 символ → 400, `limit` 0/51 → 400, регистр, юникод (кириллица), не показывает заблокированных | `GET /users?q=` |
| P2 | `user_likes_list_pagination_and_404` | Неизвестный пользователь → 404; пагинация | `GET /users/{u}/likes` |
| P2 | `likes_given_target_validation` | `target=collection` фильтрует подборки, `target=x` → 400 | `GET /users/{u}/likes/given` |
| P2 | `target_comments_pagination_and_unicode` | Пагинация `GET /comments`; 2000 эмодзи = 2000 символов → 201 | `GET/POST /comments` |
| P2 | `user_comments_feed_cascade` | Удалённая коллекция/рецензия убирает свои комментарии из ленты, `total` верный | `GET /users/{u}/comments` |
| P2 | `reputation_recalc_on_account_erase` | После `erase_user_data` лайкнувшего карма автора пересчитывается | карма через `GET /users/{u}` |
| P3 | `profile_counts_consistency` | Счётчики шапки совпадают с `total` соответствующих списков | `GET /users/{u}` |
| P3 | `profile_username_case_insensitive` | `/users/ALICE` = `/users/alice` для шапки, stats, likes | `/users/{username}/*` |
| P3 | `doc_admin_reputation_recalc` | Решить судьбу `POST /admin/reputation/recalc` (нет в роутере) — либо тест, либо убрать из доки | — |

Итого: P1 — 4, P2 — 8, P3 — 3.

### Нагрузочные сценарии
Сервер 2 ГБ / 2 ядра, без Redis.
- `GET /users/{username}` — k6 ramping 0→100 VU за 2 мин, плато 3 мин; p95 < 120 мс (много счётчиков + `UserDirectory`), 0 % 5xx.
- `GET /comments?target=entity:<slug>` — oha 100 RPS, 60 с, горячая сущность с 5 000 комментов; p95 < 100 мс.
- `GET /users/{u}/comments?offset=…` (`UNION ALL` трёх таблиц) — 20 RPS с глубоким offset (1 000+) при 50 000 комментариев; p95 < 300 мс, следить за CPU PG.
- `POST /comments` — 30 VU по 1 запросу/с: доля 429 корректна, нет 500, память процесса < 300 МБ.
- `GET /users?q=` (автодополнение «@», на каждое нажатие) — 150 RPS, p95 < 50 мс.

## Оценка
- **Нужны:** все 9. Ценные: `profile_stats_are_private_until_opened` и `user_comments_feed` (приватность аналитики — легко сломать), `user_reputation` (логика весов кармы), `social_profile` (данные из auth через справочник).
- **Дублирование:** проверка `stats_private` повторяется в трёх тестах — нормально, т.к. эндпоинты разные.
- **Устаревшего нет.**
- **Дыры:**
  - `GET /users?q=` (автодополнение «@») — в social.rs нет, есть только в `chat.rs`; лимиты `q` 1–50 / `limit` 1–50 стоит проверить отдельно.
  - `POST /admin/reputation/recalc` есть в доке, но в роутерах social его **нет** (doc устарела или эндпоинт удалён) — тест вызывает функцию напрямую.
  - Комментарии: не проверены лимит частоты (`/comments`, в доке «лимит частоты»), пагинация `GET /comments`, 401 на `DELETE /comments/{id}`, 404 у `/admin/comments/{id}`, события (если публикуются).
  - Подписки: пагинация `offset`, 404 у `/following`, события подписки (канал `User`?) не проверены.
  - `GET /users/{username}/likes` — нет 404 на неизвестного пользователя и пагинации.
  - `likes/given?target=collection` и неверный `target` → 400 не проверены.
- **Кандидаты на нагрузку:** `GET /users/{username}` (шапка профиля — много счётчиков и справочник auth), `GET /comments?target=` (страницы произведений), `GET /users/{username}/comments` (`UNION ALL` трёх таблиц с пагинацией — растёт с объёмом).
