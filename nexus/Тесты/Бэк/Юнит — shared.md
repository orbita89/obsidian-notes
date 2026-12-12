---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: libs/shared/src (юнит, #[cfg(test)])
---
# Юнит — shared

Юнит-тесты общей библиотеки `shared`: ошибки, авторизация (JWT, роли), шина событий, кэш, извлечение параметров, пагинация, почта, Tantivy-утилиты. Запуск: `cargo test -p shared --lib`. **34 теста** в 9 файлах. БД не нужна; в `cache.rs` используются `MockL2Store` (mockall) и самописный `HangingStore`.

## Покрытие по темам

### Ошибки — `error.rs` → [[Backend — архитектура]]
| Файл::тест | Что проверяет |
|---|---|
| error::maps_errors_to_status_codes | `NotFound`→404, `BadRequest`→400, `Unauthorized`→401, `Forbidden`→403, `Conflict`→409, `Unavailable`→503 |
| error::too_many_requests_tells_when_to_retry | 429 с заголовком `Retry-After` и полем `retry_after` в теле |
| error::every_error_has_a_code | тело `{"error","code"}`: `not_found`, `validation`, `email_not_verified`, `rate_limited`, `internal` (текст внутренней ошибки скрыт) |
| error::with_code_keeps_status_and_message | `with_code` меняет код, но не статус и текст; повторный вызов заменяет код; у `Internal` код не утекает |
| error::database_error_is_internal | ошибка sqlx → 500 |

### Авторизация — `auth.rs` → [[Auth#Роли]], [[Auth#Токены и сессии (JWT)]]
| Файл::тест | Что проверяет |
|---|---|
| auth::roles_are_ordered_by_privilege | `User < Vip < Author < Admin` |
| auth::issued_token_verifies | выпущенный JWT проверяется, `sub/role/sid` сохраняются |
| auth::token_signed_with_other_secret_is_rejected | чужой секрет → `Unauthorized` |
| auth::expired_token_is_rejected | просроченный (за пределами leeway 60 с) → `Unauthorized` |
| auth::only_vip_and_admin_read_books | `can_read_books` только у Vip и Admin |
| auth::require_checks_minimum_role | `require(Role)`: ниже минимума → `Forbidden` |

### Шина событий — `events.rs` → [[События (EventBus)#Устройство]]
| Файл::тест | Что проверяет |
|---|---|
| events::subscriber_gets_events_published_after_subscribe | событие до подписки не приходит, после — приходит с каналами |
| events::channel_subscriber_gets_only_its_channel_and_hub_shrinks | подписчик канала получает только свои события; после `release` канал удаляется из хаба |
| events::release_keeps_channel_with_other_subscribers | `release` не удаляет канал, у которого остались подписчики |
| events::publish_without_subscribers_is_fine | публикация без подписчиков не паникует |

### Кэш — `cache.rs` → ⚠ нет в доке (L1 moka + L2 за трейтом; в приложении L2 = `LocalStore`, Redis убран)
| Файл::тест | Что проверяет |
|---|---|
| cache::l2_timeout_falls_through_to_loader_quickly | зависший L2 не задерживает ответ (< 1 с), идёт загрузчик; фоновая запись ограничена таймаутом |
| cache::local_store_lock_is_exclusive_until_ttl_or_unlock | блокировка `LocalStore` эксклюзивна, продлевается, снимается `unlock` или по TTL |
| cache::local_cache_serves_from_l1 | повторный `get_or_load` из L1; после `invalidate` — снова загрузчик |
| cache::invalidate_deletes_twice | инвалидация удаляет ключи в L2 дважды (защита от гонки) с префиксом |
| cache::clear_drops_l1_and_l2_prefix | `clear(prefix)` чистит L1 и L2 по префиксу |
| cache::disabled_cache_always_loads | выключенный кэш всегда грузит; блокировка всегда берётся |
| cache::try_lock_uses_prefixed_key | блокировка в L2 идёт по ключу с префиксом и нужным TTL |

### Параметры запроса — `extract.rs` → [[Catalog — API#Поиск (Tantivy)]]
| Файл::тест | Что проверяет |
|---|---|
| extract::repeats_and_commas_are_one_list | `kind=a&kind=b` = `kind=a,b`; пустые значения и пробелы отбрасываются |
| extract::path_and_query_errors_are_json | неверный UUID в пути и неверный query → 400 с JSON `error`, где назван параметр |
| extract::server_errors_stay_internal | отказ экстрактора с 500 остаётся 500 |

### Прочее
| Файл::тест | Что проверяет |
|---|---|
| pagination::bounds | `limit` по умолчанию 20, зажимается в 1..100; отрицательный `offset` → 0; потолок `MAX_OFFSET` |
| db::statement_timeout_defaults_and_parses | `statement_timeout` из env: по умолчанию 30 с, мусор → 30, `0` допустим |
| db::pool_max_defaults_and_parses | размер пула из env: 0/мусор → значение по умолчанию |
| db::like_pattern_escapes_wildcards | экранирование `%`, `_`, `\` в шаблоне LIKE; пустой → `None` |
| mail::cyrillic_sender_name_is_encoded | кириллическое имя отправителя кодируется в `From:` (`=?utf-8?b?`) |
| mail::bare_address_and_quoted_name | адрес без имени, имя в кавычках, неверный адрес → ошибка |
| tantivy::normalizes_keys | нормализация ключей: регистр, `ё`→`е`, кавычки и тире убираются — [[Catalog — поиск (Tantivy)#Запрос и релевантность]] |
| tantivy::stop_words_and_terms | стоп-слова; длинный запрос режется до `MAX_QUERY_TERMS` |
| tantivy::switch_keeps_two_generations | переключение поколений индекса: `current` → последнее, хранится 2, старшее удаляется — [[Catalog — поиск (Tantivy)#Синхронизация и перестройка]] |

## Тестовые данные
- **БД нет.** Моки: `MockL2Store` (mockall, ожидания на `get/set/del/lock` с префиксом), самописный `HangingStore` (L2, который никогда не отвечает — проверка таймаута < 1 с), `LocalStore` в памяти.
- **JWT**: секрет-строка в тесте; токен с `exp` за пределами leeway 60 с; токен, подписанный другим секретом.
- **События**: `EventBus` в памяти, каналы `Channel::Thread/Entity/Room` со случайными `Uuid`.
- **Env**: `statement_timeout` = `"abc"`, `"0"`, отсутствует; размер пула `0`/мусор.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| pagination::bounds | `limit=0`, `101`, `offset=-5`, огромный offset | 1, 100, 0, `MAX_OFFSET` |
| extract::repeats_and_commas_are_one_list | `kind=a&kind=b`, `kind=a,,b, ` | `[a,b]` |
| extract::path_and_query_errors_are_json | `/x/not-a-uuid`, `?limit=abc` | 400 `{"error","code":"validation"}` с именем параметра |
| db::like_pattern_escapes_wildcards | `50%_\` , `""` | `50\%\_\\`, `None` |
| mail::cyrillic_sender_name_is_encoded | `Nexus Кино <no-reply@…>` | `=?utf-8?b?…?=` |
| tantivy::normalizes_keys | `Ёлки «Новые» — 2` | `елки новые 2` |
| error::every_error_has_a_code | `Internal("db password …")` | тело без текста ошибки |

## Что ещё покрыть
- P1 `optional_auth_user_invalid_token_is_401_missing_is_guest` — `Option<AuthUser>`: нет заголовка → `None`, битый/просроченный → 401 (правило §5).
- P1 `admin_user_extractor_rejects_vip_and_author` — `AdminUser` на роли ниже Admin → 403, без токена → 401.
- P1 `token_with_alg_none_is_rejected` — JWT с `alg: none` / HS→другой алгоритм.
- P1 `config_from_env_fails_fast_on_invalid_values` — пустой `JWT_SECRET`, неверный `DATABASE_URL`: понятная ошибка, а не паника на проде.
- P2 `event_bus_lagged_subscriber_skips_and_continues` — переполнение broadcast: `Lagged` не роняет подписчика.
- P2 `event_data_contains_only_ids` — сериализация `Event` для всех kind, кроме `chat.message.created`: в `data` только UUID/slug (правило §3).
- P2 `isr_revalidate_paths_are_deduplicated_and_disabled_noop` — `isr.rs`.
- P2 `pagination_offset_above_max_is_clamped_not_error`.
- P2 `like_pattern_handles_unicode_and_emoji`.
- P3 `tantivy_normalize_is_idempotent` — property-тест (proptest): `normalize(normalize(x)) == normalize(x)`.
- P3 `error_codes_snapshot` — snapshot всех кодов ошибок (контракт фронта).

### Нагрузочные сценарии
- `EventBus` — микробенч (criterion): 1 000 подписчиков на канал, 1 000 событий/с; метрика: задержка доставки p95 < 5 мс, память на подписчика.
- Кэш L1 (moka) — `get_or_load` 10 000 RPS в 2 потоках: hit p95 < 50 мкс, без штормов загрузчика при одновременном промахе.

## Оценка
- **Ценные**: `error::*` (контракт ошибок для фронта), `auth::*` (JWT), `events::*`, `extract::*`, `db::like_pattern_escapes_wildcards` (защита от LIKE-инъекций).
- **Под вопросом / частично устарели**: в `cache.rs` тесты `invalidate_deletes_twice`, `clear_drops_l1_and_l2_prefix`, `try_lock_uses_prefixed_key`, `l2_timeout_falls_through_to_loader_quickly` проверяют внешний L2 (раньше Redis). Redis убран, в приложении L2 — `LocalStore`. Тесты не ломаются, но проверяют абстракцию, которую никто не использует. Решить: либо упростить кэш до L1 + локальные блокировки и удалить эти 4 теста, либо оставить, если Redis может вернуться.
- **Дыры**:
  - `directory.rs` (трейты справочников), `isr.rs` (ревалидация статики), `config.rs` (разбор env), `state.rs`, `telemetry.rs` — без тестов. `Config::from_env` с неверными значениями мог бы падать на старте прода — стоит тест.
  - Нет теста на `Option<AuthUser>`: без заголовка → гость, неверный токен → 401 (правило §5 CLAUDE.md). Возможно, закрыто HTTP-сюитами.
  - Переполнение broadcast-канала `EventBus` (отставший подписчик, `Lagged`) не проверено.
- **Нагрузочные кандидаты**: сам `shared` — нет; косвенно — пропускная способность `EventBus` при массовой рассылке (см. [[Юнит — realtime]]).
