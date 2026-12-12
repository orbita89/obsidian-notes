---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/oauth.rs
---
# Тесты — oauth
Вход через OAuth/OIDC, dev-login и привязка провайдеров из профиля ([[Auth#Способы входа]]). Запуск: `make test-one T=oauth`. **15 тестов**. Поддельный OIDC-провайдер на локальном порту (`spawn_provider`: `/token` требует PKCE verifier ≥43 и client_secret, `/userinfo`), провайдер `mock`, `APP_BASE_URL=http://front.test`.

## Покрытие по эндпоинтам/темам
### Вход через провайдера
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| start_redirects_to_provider_with_state_and_pkce | 303 на `/authorize` с client_id, response_type=code, S256 challenge, state, redirect_uri на callback | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/start]] |
| providers_lists_enabled_and_unknown_provider_is_404 | `{"providers":["mock"]}`; неизвестный провайдер — 404 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/providers]] |
| new_user_is_created_and_same_provider_account_logs_into_it_again | новый user (email, display_name, verified), повторный вход — тот же id | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|callback + POST oauth/exchange]] |
| verified_email_links_to_existing_account | подтверждённый email провайдера привязывается к существующему аккаунту (без учёта регистра) и верифицирует его | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/callback]] |
| unverified_provider_email_does_not_take_over_existing_account | неподтверждённый email → редирект `?error=email_in_use` (защита от захвата) | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/callback]] |
| callback_rejects_unknown_state_and_reused_state | поддельный и повторно использованный state → `invalid_state` | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/callback]] |
| provider_errors_are_reported_to_frontend | отмена у провайдера → `access_denied`; плохой code → `provider_error` | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/callback]] |
| profile_without_email_is_rejected | профиль без email → `email_required` | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/callback]] |
| blocked_user_cannot_log_in_via_provider | `is_active=false` → `account_blocked` | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET oauth/{provider}/callback]] |
| exchange_code_is_single_use | exchange 200, повтор 400 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST oauth/exchange]] |

### Dev login
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| dev_login_is_404_when_disabled | при `dev_login=false` — 404 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST dev/login]] |
| dev_login_creates_user_with_role_and_logs_in | создаёт user с ролью author, повтор (по username) — тот же id и роль; несуществующий логин без @ — 404 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST dev/login]] |

### Привязка из профиля
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| link_attaches_provider_to_current_user_with_any_email | POST me/oauth/mock → url; callback → `/settings/accounts?linked=mock`, любой email; повтор без дубля; потом вход провайдером в этот аккаунт | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET/POST me/oauth/{provider}]] |
| link_rejects_account_of_another_user_and_second_account | `already_linked` (аккаунт у другого), `provider_already_linked` (второй аккаунт того же провайдера), `access_denied` → страница настроек | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST me/oauth/{provider}]] |
| unlink_and_link_errors | DELETE 204, повтор 404, неизвестный провайдер 404, все три пути без токена 401 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|DELETE me/oauth/{provider}]] |

## Тестовые данные
- **Фикстуры**: нет SQL-фикстур, чистая БД. `Ctx::new(pool, profile)` поднимает **мок-провайдер** `spawn_provider(profile)` — axum на `127.0.0.1:0`: token-эндпоинт отдаёт `{"access_token":"provider-token"}` либо `{"error":"invalid_grant"}`, userinfo — заданный профиль или 401.
- Профиль `profile(sub, email, verified)` = `{sub, email, email_verified, name:"Neo Anderson"}`; профиль без email `{sub:"1", name:"No Email"}`.
- Хелперы: `login_via_provider(code)` (start → callback → код обмена), `login()` → `/oauth/exchange {code}`; `dev_ctx(pool, enabled)`; для привязки `user(email)`, `authed()`, `link_via_provider(token, query)`, `linked(token)` → `/me/oauth`.
- Провайдер в конфиге — `mock`; `/oauth/providers` → `{"providers":["mock"]}`.

| Тест | Данные | Ожидаемо |
|---|---|---|
| start_redirects_… | `GET /oauth/mock/start` | 302 с `state`, `code_challenge` (PKCE S256) |
| callback_rejects_unknown_state_and_reused_state | левый / повторный `state` | редирект на фронт с ошибкой, без сессии |
| unverified_provider_email_does_not_take_over… | `email_verified:false` на занятый email | новый аккаунт, не вход в чужой |
| exchange_code_is_single_use | `/oauth/exchange` дважды | 200, затем 4xx |
| dev_login_creates_user_with_role… | `{login:"writer@example.com", role:"author"}`; `no-such-user` | 200 c ролью; 404 |

## Что ещё покрыть
- **P1** `callback_state_expires_after_ttl` — `GET /oauth/{provider}/callback`: state старше TTL → ошибка, без сессии.
- **P1** `callback_state_from_link_flow_cannot_login` — state, выданный `POST /me/oauth/{provider}`, нельзя использовать как вход (и наоборот).
- **P1** `dev_login_cannot_be_enabled_in_prod_config` — `POST /dev/login` 404 при prod-профиле даже с флагом; роль `admin` через dev только в dev.
- **P1** `unlink_last_login_method_forbidden` — `DELETE /me/oauth/{provider}` у аккаунта без пароля и с одним провайдером → 4xx (не потерять доступ).
- **P1** `exchange_code_parallel_redeem_single_winner` — два одновременных `/oauth/exchange` → один 200.
- **P2** `start_unknown_provider_404_and_redirect_param_whitelisted` — `/oauth/{provider}/start?redirect=https://evil` → не открытый редирект.
- **P2** `provider_userinfo_timeout_reported` — мок с задержкой > таймаута → ошибка фронту, не 500 висящий.
- **P2** `provider_email_unicode_and_case_normalized` — `NEO@Example.COM` и IDN-домен связываются с существующим аккаунтом.
- **P2** `blocked_user_cannot_link_provider` — заблокированный не может `/me/oauth/{provider}`.
- **P3** `providers_list_order_stable` — порядок в `/oauth/providers`.
- **Нагрузочные сценарии**: `GET /oauth/{provider}/start` — oha 100 RPS 1 мин, p95 < 30 мс, таблица state не растёт без очистки; `/oauth/exchange` — k6 20 VU, p95 < 100 мс.

## Оценка
- **Нужен ли**: ценная — критичная безопасность (state, PKCE, захват аккаунта). Дублей нет; `dev/login` используется как хелпер во многих сюитах, поэтому его тесты важны. Устаревших нет.
- **Дыры**:
  - Не проверено, что `code_verifier` действительно соответствует `code_challenge` (фейк проверяет только длину).
  - Истечение state по времени; разные `kind` провайдеров (не только OIDC — например VK/Яндекс, если есть в `OAuthKind`).
  - Unlink единственного способа входа (если пароля нет) — есть ли защита? Не проверено.
  - Rate limit 30/мин с IP на OAuth не проверен.
  - Не проверено, что dev/login 404 при выключенном флаге для всех вариантов тела.
- **Нагрузка**: не горячие (вход по редиректам); при нагрузке интересен только `oauth/exchange`.
