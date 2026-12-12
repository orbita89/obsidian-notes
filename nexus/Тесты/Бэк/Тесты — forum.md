---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/forum.rs
---
# Тесты — forum

> [!warning] В архиве с 2026-12-11
> Все 12 тестов помечены `#[ignore = "форум в архиве …"]` и в CI не запускаются. Маршруты `/social/threads*` и `/social/posts*` в коде живы, на фронте вместо форума заглушка. Код тестов сохранён. Чтобы вернуть, убрать `#[ignore]` или запустить `cargo test -p nexus --test forum -- --ignored`.

Форум social: темы с привязкой к нескольким сущностям, сообщения с ветками, модерация, события. Запуск: `make test-one T=forum`. **12 тестов**. Фикстура `fixtures/catalog.sql`, пользователи через `dev/login`; хелпер проверяет, что любая ошибка — `{"error","code"}`. Дока: [[Social — API#Форум]].

## Покрытие по эндпоинтам/темам

### Темы
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| create_thread_needs_author_role | Гость 401, user 403, author 201 (поля, порядок сущностей = порядок запроса, kind, posts_count 0, is_locked false, last_post_at = created_at, posts.limit 50); admin тоже создаёт | [[Social — API#Форум\|POST /threads]] |
| create_thread_validates_fields | Набор невалидных тел → 400, ничего не создано (total 0) | [[Social — API#Форум\|POST /threads]] |
| get_thread | Тема с body и сущностями; несуществующая 404; не-uuid 400; `limit=x` 400 | [[Social — API#Форум\|GET /threads/{id}]] |
| thread_lists_new_and_active | `sort=new` / по умолчанию active (ответ поднимает тему); в списке нет body; limit/offset; темы у сущностей (одна тема у двух сущностей) и у пользователя; неизвестные 404; `sort=popular` 400 | [[Social — API#Форум\|GET /threads, /entities/{slug}/threads, /users/{username}/threads]] |
| update_own_thread | Правка заголовка — `edited_at`; набор сущностей заменяется целиком; неизвестная сущность 400 без изменений; чужую 403 даже admin; гость 401; нет темы 404; валидация 400 | [[Social — API#Форум\|PATCH /threads/{id}]] |
| delete_own_thread | Чужой 403, гость 401, автор 204, затем 404; сообщения удалены каскадом; у сущности 0 тем | [[Social — API#Форум\|DELETE /threads/{id}]] |

### Сообщения
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| posts_form_branches | 201 с author/thread_id/parent_id/reply_to; плоский список по времени + ветки; posts_count, last_post_at; пагинация posts; родитель из другой темы/несуществующий 400; гость 401; нет темы 404 | [[Social — API#Форум\|POST /threads/{id}/posts]] |
| update_own_post | Автор 200 + edited_at; чужой 403; гость 401; валидация 400; нет 404 | [[Social — API#Форум\|PATCH /posts/{id}]] |
| delete_post_with_replies_leaves_placeholder | Без ответов — удаляется целиком; с ответами — заглушка (body/author null), posts_count уменьшается; заглушку нельзя удалить/изменить (404), ответить (400); удаление последнего ответа уносит заглушку | [[Social — API#Форум\|DELETE /posts/{id}]] |

### Модерация, профиль, события
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| admin_deletes_any_post | user 403, гость 401, admin 204 (заглушка при ответах), нет 404 | `DELETE /admin/posts/{id}` — [[Social — API#Модерация]] |
| profile_counts_forum_activity | threads_count/posts_count в профиле, удалённое (и заглушки) не считаются | [[Social — API#Лайки, реакции, профиль\|GET /users/{username}]] |
| forum_publishes_events_with_ids_only | Шина: thread/post created/updated/deleted с каналами (старая и новые сущности при смене набора), data только id; при ошибке (403) событий нет | [[События (EventBus)#Все события (social)]] |

## Тестовые данные
- **Фикстура** `fixtures/catalog.sql`: сущности `dune-2021`, `dune-novel`, `dune-part-two-2024` и др. для привязки тем.
- **Пользователи**: `dev/login` с ролями `user`, `author`, `admin`; хелпер `expect()` проверяет статус и что любая ошибка — `{"error","code"}`; `items()`/`pluck()` для списков.
- **Хелперы данных**: `thread(title, entities)` → `POST /threads` `{"title", "body":"Текст темы", "entities"}`; `post(body, parent)` → `POST /threads/{id}/posts`.
- **Шина**: `state.events.subscribe()` в `forum_publishes_events_with_ids_only`.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| create_thread_needs_author_role | `{"title":"  Дюна: книга против фильма ","body":" Сравниваем. ","entities":[...]}` | trim; 401/403/201; порядок entities как в запросе; `posts_count` 0, `is_locked` false |
| create_thread_validates_fields | `entities: []`; дубль `dune-2021`; `no-such-entity`; title `"   "`; body `""`; title 201 символ; body 20 001; 11 entities; лишнее поле `pinned`; без entities | все 400, `total` 0 |
| get_thread | не-uuid id, `limit=x` | 400; нет темы 404 |
| thread_lists_new_and_active | `sort=new`, `sort=popular` | порядок; `popular` 400 |
| update_own_thread | `{"title":"Стало"}`, `{"entities":["dune-part-two-2024","dune-novel"],"body":"Новый"}`, `["dune-novel","unknown"]`, `{"entities":[]}` | `edited_at`; замена целиком; 400 без изменений |
| posts_form_branches | `{"body":"  Первый  "}`, `parent_id` из другой темы, body `"   "`, 10 001 символ, `{}` | trim; 400 |
| delete_post_with_replies_leaves_placeholder | ответ на заглушку | body/author null; 404/400 |

## Что ещё покрыть
- **P1** `locked_thread_rejects_posts` — тема с `is_locked=true` (SQL): `POST /threads/{id}/posts` → 400/403, событие не публикуется.
- **P1** `admin_deletes_foreign_thread` — `DELETE /threads/{id}` от admin: 204 или 403 по коду; каскад постов; `thread.deleted` после commit.
- **P1** `post_event_has_no_body` — `post.created/updated` data только `{thread_id, post_id, author_id}` для ответа в ветке (parent_id).
- **P1** `failed_post_publishes_nothing` — 400 (родитель из другой темы) и 404: шина пуста.
- **P2** `thread_and_post_length_boundaries` — title ровно 200, body 20 000, post 10 000, 10 entities → 201 (граница включительно).
- **P2** `threads_pagination_edges` — `limit=0`/`101` → 400, `limit=100` ок, `offset` > total → пустые items с верным total.
- **P2** `concurrent_posts_keep_counters_consistent` — 20 параллельных постов: `posts_count` = 20, `last_post_at` = max.
- **P2** `thread_cascade_on_entity_delete` — удаление сущности снимает привязку; тема без сущностей не ломает список.
- **P2** `user_deletion_keeps_threads_anonymized` — удалённый аккаунт: темы/посты автора (null или «удалён») без 500.
- **P2** `updated_at_trigger_on_thread_edit` — `updated_at` меняется триггером, `last_post_at` при правке не меняется.
- **P3** `unicode_and_emoji_titles_roundtrip` — title с эмодзи/RTL/комбинированными символами, длина в символах (не байтах) 200.
- **P3** `deleted_thread_post_endpoints_404` — PATCH/DELETE поста удалённой темы → 404.

### Нагрузочные сценарии
- `GET /threads?sort=active&limit=50` (oha): 100 RPS, 2 мин, 50 соединений; p95 < 80 мс, CPU < 70 %.
- `GET /threads/{id}` с 1000 постами: 50 RPS; p95 < 150 мс.
- Смешанный k6: 90 % чтений `/entities/{slug}/threads`, 10 % `POST /threads/{id}/posts`; 60 RPS суммарно; p95 записи < 200 мс, 0 дедлоков на счётчиках.

## Оценка
- **Нужен ли:** все ценные, дублей нет. Устаревших нет.
- **Дыры:** `is_locked` есть в модели и проверяется в `posts.rs` («в закрытой теме нельзя»), но эндпоинта закрытия темы в роутерах нет и тест на 403/400 в закрытой теме отсутствует — либо дописать эндпоинт+тест, либо убрать из доки; удаление темы админом (`DELETE /threads/{id}` admin) не проверено; лимиты длины (title 200, body 20 000/10 000, entities ≤10) — проверьте, что `create_thread_validates_fields` покрывает все границы; `reply.created` проверен только в [[Тесты — realtime]].
- **Нагрузочные кандидаты:** `GET /threads` (active, сортировка по last_post_at), `GET /entities/{slug}/threads`, `GET /threads/{id}` с постами.
