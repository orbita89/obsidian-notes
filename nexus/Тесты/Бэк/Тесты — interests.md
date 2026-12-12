---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/interests.rs
---
# Тесты — interests

Интересы social (кнопка «Следить» на сущности) и события для realtime. Запуск: `make test-one T=interests`. **2 теста**. Фикстура `fixtures/catalog.sql`, пользователи через `dev/login`. Дока: [[Social — API#Интересы]].

## Покрытие по эндпоинтам/темам

### `/entities/{slug}/interest`
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| add_list_and_remove_interests | Гость 401; неизвестная сущность 404; GET до добавления 404; PUT 204, повтор — без события; событие `interest.added` в `Channel::User`, data `{entity_id}`; GET своего (entity, since); чужие не видны (404), гость 401; DELETE 204 + `interest.removed`; повторный DELETE и неизвестная 404 | [[Social — API#Интересы\|GET/PUT/DELETE /entities/{slug}/interest]], [[События (EventBus)#Все события (social)]] |
| interests_are_limited | Лимит 500 (сущности вставлены SQL): 501-й → 400, уже добавленный — 204 | [[Social — API#Лимиты валидации]] |

## Тестовые данные
- **Фикстура** `fixtures/catalog.sql`: теги `sci-fi`, `fantasy`, `unused`; сущности `dune-novel` (book), `dune-2021`, `dune-part-two-2024` (movie), `witcher-3` (game), `no-date` (series); люди `denis-villeneuve`, `timothee-chalamet`, `frank-herbert`.
- **Пользователи**: `POST /auth/dev/login` с `{"login": "<name>@example.com", "role": "user"}` (alice, bob). Фейковых справочников нет — настоящие `catalog`/`social` через `nexus::build_app`.
- **Шина**: подписка на `state.events` до запросов, хелпер `drain()` вычитывает `Receiver<Arc<Event>>` и сверяет kind/channel/data.
- **Лимит**: 500 сущностей вставляются прямым SQL (`INSERT ... generate_series`) и в `entity_interests` — чтобы не делать 500 HTTP-запросов.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| add_list_and_remove_interests | PUT/GET/DELETE `/entities/dune-2021/interest`; slug `no-such`; без токена | 401 гость; 404 неизвестная; 204; data `{"entity_id": <uuid>}`; повторный PUT — 204 без события; GET → `entity_id`, `since` |
| interests_are_limited | 500 интересов в БД + PUT 501-й | 400 `{error, code}`; PUT уже добавленной — 204 |

## Что ещё покрыть
- **P1** `person_interest_add_remove_publishes_ids` — PUT/DELETE `/people/{slug}/interest`: 204, событие `interest.added/removed` в `Channel::User` с `{"person_id"}` только после commit; гость 401.
- **P1** `tag_interest_add_remove_publishes_ids` — то же для `/tags/{slug}/interest` (`{"tag_id"}`), 404 для `tags/nope`.
- **P1** `interest_error_publishes_nothing` — 404/400 (лимит) не публикуют события (drain пуст).
- **P2** `person_and_tag_interests_are_limited` — лимит для людей/тегов (501-й → 400), если общий — проверить, что считается раздельно/вместе по коду.
- **P2** `parallel_put_interest_is_idempotent` — 10 параллельных PUT одной сущности: одна строка (уникальный индекс), ровно одно событие, нет 500.
- **P2** `interests_cascade_on_entity_and_user_delete` — удаление сущности (admin) и аккаунта чистят `entity_interests` (ON DELETE CASCADE).
- **P2** `interest_directory_in_use_lists` — `InterestDirectory::entities_in_use/people_in_use/tag_ids/room_ids` возвращают ожидаемые id одним запросом.
- **P3** `get_interest_unicode_and_case_slug` — slug в верхнем регистре / с юникодом → 404, не 500.
- **P3** `delete_unknown_person_tag_interest_is_404` — DELETE несуществующего интереса человека/тега 404.

### Нагрузочные сценарии
- `PUT/DELETE /entities/{slug}/interest` (oha): 50 RPS в течение 60 с, 20 соединений; цель p95 < 50 мс, 0 ошибок; следить за пулом PG.
- WS reconnect-шторм (k6): 500 соединений за 10 с с auth → чтение интересов через `InterestDirectory`; p95 `authenticated` < 300 мс, RSS < 1,5 ГБ.

## Оценка
- **Нужен ли:** оба ценные, компактные.
- **Дыры:** `/people/{slug}/interest` и `/tags/{slug}/interest` проверены только попутно в [[Тесты — chat]] (`person_and_tag_rooms`) — нет лимита, событий в шине (`person_id`/`tag_id`), DELETE 404. В доке указаны `GET /interests`, `/interests/people`, `/interests/tags` — **в роутерах social их нет** (⚠ дока расходится с кодом). `InterestDirectory` (`entities_in_use`, `people_in_use`) тестами не покрыт.
- **Нагрузочные кандидаты:** нет горячих; косвенно — чтение интересов при WS auth (см. [[Тесты — realtime]]).
