---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/auth.rs
---
# Тесты — auth
HTTP-тесты модуля [[Auth]]: регистрация, вход по паролю и по ссылке из письма, refresh/сессии, пароль, админка пользователей, rate limit, чистка токенов. Запуск: `make test-one T=auth`. **28 тестов**. Чистая БД на тест (`test_utils::db`), письма — в фейковый `outbox` (токен вынимается из текста письма), `login_as` ставит роль прямо в БД.

## Покрытие по эндпоинтам/темам
### Регистрация и подтверждение email
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| register_sends_verification_email_and_returns_unverified_user | 201, role=user, `email_verified_at`=null, нет `password_hash` и токенов; письмо со ссылкой `/auth/verify-email?token=` | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST register]] |
| login_requires_verified_email | вход неподтверждённого — 403 `email_not_verified`; с неверным паролем — 401 (не раскрывает) | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST login]] |
| verify_email_logs_in_and_token_is_single_use | verify → 200 + токены и verified; повтор того же токена — 400; затем логин 200 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST email/verify]] |
| resend_verification_invalidates_previous_link | resend (email в другом регистре) → 202, новый токен ≠ старому, старый — 400, новый — 200 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST email/verify/resend]] |
| register_rejects_duplicates_case_insensitively | 409 `email_taken` / `username_taken` без учёта регистра | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST register]] |
| register_validates_input | короткий пароль — 400 `validation`; неразобранное тело — 400 (а не 422 axum) | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST register]] |

### Вход
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| login_by_email_or_username | вход по username и по email (регистр) — 200 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST login]] |
| login_fails_the_same_way_for_wrong_password_unknown_user_and_blocked | неверный пароль / нет юзера / `is_active=false` — одинаковый 401 `invalid_credentials` | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST login]] |
| me_requires_valid_token | GET me: 200 с токеном, 401 без и с мусорным токеном | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET me]] |
| email_login_creates_account_for_new_address | magic-link: 202, confirm создаёт user (verified, username `trinity_*`), повтор ссылки 400, пароля нет → 401 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST email/login, email/login/confirm]] |
| email_login_signs_into_existing_account_and_verifies_email | ссылка входит в существующий аккаунт (тот же id) и подтверждает email | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST email/login/confirm]] |
| email_login_is_silently_ignored_for_blocked_user | заблокированному — 202, но письмо не отправлено | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST email/login]] |

### Refresh и сессии
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| refresh_rotates_token | ротация: новый токен ≠ старому, новый работает | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST refresh]] |
| reusing_revoked_refresh_token_revokes_all_sessions | повтор старого токена после окна grace → 401 и отзыв всей цепочки (свежий тоже 401) | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST refresh]] |
| refresh_retry_within_grace_window_rotates_lost_token | повтор в окне выдаёт новую пару, сессия одна; после окна все три токена 401 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST refresh]], [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET sessions]] |
| logout_revokes_refresh_token | logout 204, refresh затем 401 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST logout]] |
| sessions_list_marks_current_and_revokes_one | список 2 сессий, ровно одна `current`; DELETE чужой своей сессии 204 → её refresh 401, текущая жива | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET/DELETE sessions/{id}]] |
| cannot_revoke_someone_elses_session | DELETE сессии другого пользователя — 404, его refresh жив | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|DELETE sessions/{id}]] |
| logout_all_revokes_every_session | 204, все refresh — 401 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST logout-all]] |

### Пароль
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| password_reset_via_email_revokes_sessions | forgot 202 → reset 204; старый пароль 401, новый 200, старые сессии отозваны | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST password/forgot, password/reset]] |
| forgot_password_for_unknown_email_looks_the_same | неизвестный email — тоже 202, писем нет | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST password/forgot]] |
| change_password_keeps_current_session_only | неверный текущий — 400; успех 204: текущая сессия жива, другие отозваны | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|POST password/change]] |

### Админка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| admin_endpoints_require_admin_role | user/author → 403 `forbidden`, без токена 401 `unauthorized`, admin 200 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET admin/users/page]] |
| admin_searches_users_page | Page: limit/offset, порядок, поиск `q` по username/email без регистра, `%`/`_` буквально, `limit=x` → 400, 403/401 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|GET admin/users/page]] |
| admin_promotes_user_to_author | PATCH role → 200 author, новая роль видна при логине | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|PATCH admin/users/{id}/role]] |
| admin_blocks_user_and_revokes_sessions | status false → refresh и логин 401; true → снова вход | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|PATCH admin/users/{id}/status]] |
| admin_cannot_demote_or_block_self | себе role/status — 400 | [[Auth#Эндпоинты (`/api/v1/auth/...`)\|PATCH admin/users/{id}/role, status]] |

### Защита и фон
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| login_attempts_are_rate_limited_per_account | 10 неверных попыток 401, 11-я — 429 `rate_limited` | [[Auth#Защита\|rate limit]] |
| cleanup_deletes_only_expired_tokens | `auth::cleanup::run` удаляет только просроченные refresh (1) и email-токены (2) | [[Auth#Защита\|фоновая чистка]] |

## Тестовые данные
- **Фикстуры**: SQL-фикстур нет — `test_utils::db(&nexus::MIGRATOR, &[])` даёт чистую БД. Данные создаются через HTTP-хелперы `Ctx`: `register_verified(username)` (register `{username}@example.com` + пароль `PASSWORD` → `/email/verify` по токену из перехвата почты `ctx.email_token(email)`), `login(login)`, `login_as(username, role)` (роль ставится в БД), `age_rotations()` (сдвиг времени ротации refresh для grace-window).
- **Моки**: почта — in-memory отправитель (токен читается из письма); внешних сервисов нет. Rate-limit-счётчики — общие на один `app()` (как в проде).
- **Пользователи/роли**: `neo`, `trinity`, `Trinity+nexus@Example.com` (email-login создаёт аккаунт), admin/author/user через `login_as`.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| register_validates_input | `password: "short"`; тело без полей; `email: 1` | 400, `code = "validation"`, `error` строка (не 422) |
| register_rejects_duplicates_case_insensitively | `NEO@example.com` / username `NEO` при существующем `neo` | 409 |
| resend_verification_invalidates_previous_link | resend на `NEO@example.com` | старый токен 4xx, новый 200 |
| login_fails_the_same_way_… | wrong password / unknown / blocked | одинаковый 401 и тело |
| refresh_retry_within_grace_window_… | повтор refresh тем же токеном | в окне — новая пара, вне — отзыв всех сессий |
| login_attempts_are_rate_limited_per_account | 10× wrong-password, 11-й | 10×401, затем 429 `rate_limited` |
| admin_cannot_demote_or_block_self | PATCH role `user` / `is_active:false` на себя | 4xx, роль не изменилась |
| cleanup_deletes_only_expired_tokens | просроченные и живые токены в БД | удалены только просроченные |

## Что ещё покрыть
- **P1** `delete_account_requires_email_confirmation_and_cascades` — `POST /me/delete` + `/me/delete/confirm`: без подтверждения аккаунт жив; после — сессии/oauth/аватар удалены каскадом, событие User после commit, data только id.
- **P1** `email_change_confirm_rejects_taken_email_and_foreign_token` — `POST /me/email`, `/email/change/confirm`: чужой/повторный токен 4xx, занятый адрес (в другом регистре) 409.
- **P1** `password_reset_token_single_use_and_expires` — `/password/reset`: повтор токена и просроченный → 4xx; слабый пароль 400.
- **P1** `register_parallel_same_username_one_wins` — два параллельных `/register` → ровно один 201, второй 409 (уникальный индекс lower()).
- **P1** `avatar_upload_rejects_non_image_and_oversize` — `POST /me/avatar`: svg/html, > лимита, пустой файл → 400; `GET /avatars/{id}` неизвестный → 404.
- **P1** `refresh_parallel_same_token_no_double_session` — две одновременные `/refresh` одним токеном не создают 2 активные цепочки.
- **P2** `patch_me_validates_username_limits_and_unicode` — `PATCH /me`: пустой, > лимита, эмодзи/кириллица, пробелы → 400; `updated_at` растёт (триггер).
- **P2** `admin_users_page_pagination_edges` — `/admin/users/page?limit=0|101|offset=-1` → 400, `limit=100` ок, `total` верен.
- **P2** `admin_status_and_role_unknown_user_404` — `PATCH /admin/users/{id}/role|status` с несуществующим uuid → 404, невалидная роль → 400.
- **P2** `revoke_unknown_session_404` — `DELETE /sessions/{id}` случайный id → 404.
- **P2** `email_login_rate_limited` — `/email/login`, `/password/forgot`, `/email/verify/resend` ограничены по адресу (без отличия существующих).
- **P3** `me_after_role_change_reflects_new_role` — `GET /me` после промоута отдаёт новую роль без перелогина (или документировать TTL access).
- **P3** `login_trims_and_casefolds_login` — `" Neo "` при входе.
- **Нагрузочные сценарии**: `POST /login` (argon2!) — oha 5→20 RPS 2 мин, цель p95 < 500 мс, CPU не 200 % дольше секунд (2 ядра); `POST /refresh` — k6 50 VU, p95 < 50 мс, RPS ≥ 300; `GET /me` — 200 RPS, p95 < 20 мс; проверить что rate-limit не съедает память (без Redis, in-process).

## Оценка
- **Нужен ли**: вся сюита ценная — это безопасность входа на проде. Дубли минимальные: проверка 403/401 в `admin_searches_users_page` повторяет `admin_endpoints_require_admin_role` (можно убрать хвост). Устаревших нет.
- **Дыры**:
  - `POST me/delete`, `POST me/delete/confirm`, `DELETE me` (удаление аккаунта) — проверить, покрыты ли в [[Тесты — profile]]; в доке Auth этих путей нет ⚠ нет в доке.
  - PATCH me, me/avatar, avatars/{id}, me/email, email/change/confirm — в этой сюите нет (смотреть `profile.rs`).
  - Нет 404 для PATCH admin/users/{неизвестный id}, нет 400 на невалидную роль; нет 403 для author на PATCH role/status.
  - Rate limit по IP (30/мин) и по письмам на адрес (5) не проверен; `Retry-After` не проверяется.
  - `email/verify` с просроченным токеном; refresh с просроченным токеном.
  - Таблица дока упоминает `GET admin/users` (legacy) — в роутере его уже нет ⚠ дока устарела.
  - События: модуль auth событий не публикует — проверять нечего.
- **Нагрузка**: `POST login` (argon2/bcrypt — CPU на слабом сервере 2 ядра), `POST refresh` (каждая вкладка каждые N минут), `GET me`.
