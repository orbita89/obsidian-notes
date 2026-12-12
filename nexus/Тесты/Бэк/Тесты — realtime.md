---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/realtime.rs
---
# Тесты — realtime

Настоящий WebSocket `/ws` против приложения на случайном порту; события вызываются обычными REST-запросами к social (общая шина). Запуск: `make test-one T=realtime`. **6 тестов**. Фикстура `fixtures/catalog.sql`, пользователи через `dev/login`. Дока: [[Realtime]], [[События (EventBus)]].

## Покрытие по эндпоинтам/темам

### Гость и каналы
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| guest_gets_events_of_subscribed_channels | subscribe → `subscribed`; `thread.created` по каналу сущности, data — только id; при подписке на тему и сущность `post.created` приходит один раз, без body; `post.updated/deleted`; `review.created` по своей сущности, чужая не приходит; unsubscribe темы; `thread.updated/deleted` | [[Realtime#Протокол]], [[Realtime#Каналы]], [[События (EventBus)#Все события (social)]] |
| bad_messages_get_errors | Подписка всё-или-ничего (кривой канал — ошибка, ничего не подписано); неизвестный type, subscribe без channels, auth с мусорным токеном → `error`; ping → pong | [[Realtime#Клиент → сервер]] |
| manual_channels_are_limited | Лимит 200 ручных каналов, повторная подписка лимит не тратит | [[Realtime#Лимиты и heartbeat (`modules/realtime/src/lib.rs`)]] |

### Вход и интересы
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| auth_adds_personal_channel_and_interests | auth → `authenticated` (user_id, expires_at), каналы `user:me` + интересы + системные комнаты; рецензия по интересу без subscribe; `reply.created` в user:me (на свои ответы нет); `interest.added/removed` на лету меняют подписку; чужие личные события не приходят | [[Realtime#Как доставляется событие]], [[Social — API#Интересы\|/entities/{slug}/interest]] |
| expired_token_downgrades_to_guest | Предупреждение об истечении (<1 мин), после истечения `user:me`/интересы/системные снимаются, ручные остаются; продление новым auth — без `auth_expired` | [[Realtime#Продление входа без разрыва]] |
| new_connection_of_user_replaces_old_one | Новое соединение пользователя закрывает старое кодом 4000 «replaced»; повторный auth в том же соединении — нет; гости не ограничены | [[Realtime#Лимиты и heartbeat (`modules/realtime/src/lib.rs`)]] |

## Тестовые данные
- **Фикстура** `fixtures/catalog.sql` (сущности `dune-2021`, `dune-part-two-2024`, `dune-novel`, `witcher-3`; люди, теги `sci-fi`/`fantasy`).
- **Сервер**: `nexus::build_app` на `127.0.0.1:0` (случайный порт), WS-клиент tokio-tungstenite; хелперы `subscribe(channels)` → `subscribed`, `auth(token)` → `authenticated`, `request(msg, reply)`, `names()` — список kind событий.
- **Пользователи**: `dev/login` с ролями `user`/`author` (author создаёт темы). События порождаются REST: `POST /threads` `{"title":"Тема","body":"Текст","entities":[...]}`, `POST /threads/{id}/posts` `{"body":"Сообщение","parent_id":...}`, рецензия `{"rating": 8}`.
- **Время токена**: короткоживущий JWT для `expired_token_downgrades_to_guest` (предупреждение < 1 мин).
- **Невалидные сообщения**: `{"type":"dance"}`, `{"type":"subscribe"}` без channels, `{"type":"auth","token":"not-a-jwt"}`, кривой канал в списке; `{"type":"ping"}` → `pong`.
- **Лимит**: 200 ручных каналов + 201-й; повтор `entity:dune-2021` лимит не тратит.
- **В ответе**: data событий = только id (`thread_id`, `author_id`), без `body`; код закрытия 4000 `replaced`.

## Что ещё покрыть
- **P1** `idle_connection_is_closed_by_heartbeat` — без pong/ping клиент закрывается по таймауту (`modules/realtime/src/lib.rs`).
- **P1** `oversized_ws_message_is_rejected` — фрейм > лимита (например 64 КБ) → error/закрытие, сервер жив.
- **P1** `ws_message_flood_is_rate_limited` — 1000 сообщений/с от одного клиента: ограничение или закрытие, другие клиенты получают события.
- **P1** `guest_cannot_subscribe_to_foreign_user_channel` — `subscribe user:<чужой id>` → error, личные события не утекают.
- **P2** `slow_client_lagged_does_not_block_others` — переполнение broadcast-буфера: медленный клиент получает lagged/закрытие, быстрый — все события.
- **P2** `person_and_tag_channel_events` — события по `person:`/`tag:` (кроме чата) приходят подписчикам.
- **P2** `unsubscribe_unknown_channel_is_noop` — отписка от неподписанного канала без ошибки, лимит не меняется.
- **P2** `auth_after_user_blocked_is_rejected` — заблокированный пользователь (admin set_status) с ещё живым токеном → error/гость.
- **P2** `follow_and_like_events_reach_user_channel` — `Channel::User` для подписок/лайков.
- **P3** `subscribe_with_unicode_slug` — `entity:дюна`/эмодзи → error, не паника.
- **P3** `ping_pong_keeps_connection_alive` — регулярный ping продлевает соединение дольше таймаута.

### Нагрузочные сценарии
- k6 WS: ступени 200 → 1000 → 2000 соединений (по 2 мин), каждое с 5 подписками; метрика: RSS < 1,5 ГБ, CPU < 80 % из 2 ядер, p95 доставки события < 200 мс.
- Fan-out: 1000 подписчиков `entity:dune-2021`, 10 событий/с через REST (oha); p95 задержки доставки < 300 мс, 0 lagged.
- Reconnect после деплоя: 1000 соединений с auth за 15 с; p95 `authenticated` < 500 мс, без ошибок пула PG.

## Оценка
- **Нужен ли:** все 6 ценные и компактные, дублей внутри нет. Пересечение с [[Тесты — chat]] (код 4000) и с [[Тесты — forum]] (`forum_publishes_events_with_ids_only` проверяет то же событие на уровне шины) — это разные уровни, оставить.
- **Дыры:** heartbeat/таймаут простоя и закрытие по нему не проверены; лимит размера сообщения / частоты сообщений клиента; события каналов `person:`/`tag:` (кроме чата) и `Channel::User` для подписок/лайков; unsubscribe от неподписанного канала; поведение при переполнении буфера медленного клиента (lagged).
- **Нагрузочные кандидаты:** число одновременных WS-соединений (2 ГБ / 2 ядра), fan-out одного события на N подписчиков, массовый reconnect после деплоя (auth + подписка интересов → запросы к `InterestDirectory`).
