---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: modules/realtime/src (юнит, #[cfg(test)])
---
# Юнит — realtime

Юнит-тесты крейта `realtime`. Запуск: `cargo test -p realtime --lib`. **2 теста** в одном файле `registry.rs`. Без БД и сети. WebSocket целиком проверяет `app/tests/realtime.rs`.

## Покрытие по темам

### Реестр соединений → [[Realtime#Лимиты и heartbeat (`modules/realtime/src/lib.rs`)]]
| Файл::тест | Что проверяет |
|---|---|
| registry::new_slot_replaces_old_one | один WS на человека: новое соединение того же пользователя отменяет (`CancellationToken`) старое; чужой пользователь не мешает; drop старого слота не удаляет новый, drop нового — освобождает место |
| registry::total_connections_are_limited_and_released | общий лимит соединений (`connect(2)`): третье → `None`; после drop место освобождается |

## Тестовые данные
- **Без БД и сети**: `Registry` в памяти, пользователи — случайные `Uuid`; `connect(2)` — искусственно низкий общий лимит вместо `MAX_CONNECTIONS` 5 000.
- Остальные константы (`MAX_CONNECTIONS_PER_USER` 1, `MAX_CONNECTIONS_PER_IP` 10, `MAX_GUESTS_PER_IP` 3, `MAX_CHANNELS` 200, `MAX_MESSAGE_SIZE` 16 КБ, буферы 4/4/64 КБ) юнитами не проверяются.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| registry::new_slot_replaces_old_one | два `acquire(u1)`, один `acquire(u2)` | первый слот отменён, у u2 нет; drop старого не освобождает новый |
| registry::total_connections_are_limited_and_released | 3 × `connect(2)` | третий `None`, после drop — `Some` |

## Что ещё покрыть
- P1 `ip_limits_guests_capped_at_three_per_ip` — 4-й гость с одного `X-Real-IP` отклонён; другой IP проходит.
- P1 `ip_limits_authenticated_releases_guest_slot` — `authenticated()` уменьшает счётчик гостей, но не общий; drop не уходит в минус (`saturating_sub`).
- P1 `ws_rejects_message_over_16kb` — кадр > `MAX_MESSAGE_SIZE` закрывает соединение; `GET /ws`.
- P1 `subscribe_to_private_room_without_membership_is_denied` — канал `Room`/`User` чужого пользователя.
- P2 `channels_limit_200_per_connection` — 201-я подписка → ошибка.
- P2 `release_on_disconnect_removes_empty_channels` — хаб не растёт после ухода.
- P2 `heartbeat_timeout_closes_idle_connection` — `tokio::time::pause`.
- P2 `token_refresh_over_ws_extends_session_and_expired_closes`.
- P2 `chat_send_rate_limited_per_user`.
- P3 `unknown_message_type_returns_error_frame`.

### Нагрузочные сценарии
- `GET /ws` — `scripts/ws-load.mjs` 2 000 → 5 000 гостевых (с разных IP через заголовок в стенде): RSS на соединение (цель < 50 КБ), отказ на 5 001-м.
- Рассылка `chat.message.created` в комнату с 1 000 подписчиков, 10 сообщений/с: p95 доставки < 200 мс, CPU < 150 %.
- Шторм переподключений: 1 000 соединений за 5 с: нет утечек слотов (после закрытия `user_connections == 0`).

## Оценка
- **Нужны оба**: защищают решение «WS только у открытого чата и один на человека» (слабый сервер, 2 ГБ).
- **Дыры**:
  - `IpLimits` (лимит соединений и гостей с одного `X-Real-IP`, переход гостя в вошедшего через `authenticated()`) — **ни одного теста**, хотя логика с двумя счётчиками и `saturating_sub` легко ломается.
  - `channels.rs` (подписка на каналы, `release` при уходе) и `connection.rs` (протокол, heartbeat, продление входа) — без юнитов.
  - Фильтрация событий по каналам проверена только в `shared::events` (см. [[Юнит — shared]]).
- **Нагрузочные кандидаты**: число одновременных WS (лимит, память на соединение), рассылка `chat.message.created` в комнату с N подписчиками, шторм переподключений.
