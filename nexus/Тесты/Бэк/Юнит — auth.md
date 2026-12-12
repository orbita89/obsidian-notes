---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: modules/auth/src (юнит, #[cfg(test)])
---
# Юнит — auth

Юнит-тесты внутри крейта `auth`: чистые функции без БД и HTTP. Запуск: `cargo test -p auth --lib` (входит в `make test-fast`). **17 тестов** в 6 файлах. Фикстур и фейков нет: картинки для аватаров собираются в памяти (PNG через `image`).
HTTP-поведение модуля проверяют сюиты `app/tests/auth.rs`, `oauth.rs`, `profile.rs`, см. их заметки.

## Покрытие по темам

### Аватары — `avatars.rs` → [[Auth#Профиль|PUT /auth/me/avatar]]
| Файл::тест | Что проверяет |
|---|---|
| avatars::reencodes_to_webp_and_keeps_small_images_as_is | PNG 64×48 пережимается в WebP (сигнатура `RIFF…WEBP`), маленькое изображение не масштабируется |
| avatars::downscales_long_side | картинка больше `MAX_SIDE` уменьшается по длинной стороне с сохранением пропорций |
| avatars::rejects_everything_that_is_not_an_image | мусор и нули → ошибка с кодом `not_an_image` (→ 400) |

### Пароли и токены — `crypto.rs` → [[Auth#Токены и сессии (JWT)]]
| Файл::тест | Что проверяет |
|---|---|
| crypto::verifies_own_hash_only | хеш пароля проверяется только верным паролем |
| crypto::missing_hash_never_verifies | у аккаунта без пароля (OAuth) проверка всегда `false` (без паники, защита от тайминга) |
| crypto::tokens_are_unique_and_hashed_deterministically | токен — 64 символа, уникален; `hash_token` детерминирован и не равен самому токену |

### Валидация — `validate.rs` → [[Auth#Эндпоинты (`/api/v1/auth/...`)]]
| Файл::тест | Что проверяет |
|---|---|
| validate::accepts_valid_values | допустимые email, username (`neo_1.x-y`), пароль ≥ 8, display_name, bio, https-аватар, `None` |
| validate::rejects_invalid_values | email без `@`/на `localhost`/с пробелом; username < 3 или кириллица; короткий пароль; display_name > 64; bio > 1000; аватар `http://`, пустой хост, `javascript:`, > 500 символов |

### Лимиты — `rate_limit.rs` → [[Auth#Защита]]
| Файл::тест | Что проверяет |
|---|---|
| rate_limit::login_attempts_are_limited_per_account_case_insensitively | 10 попыток входа на аккаунт, 11-я (в другом регистре) → `TooManyRequests` с `retry_after` 89–90 с; другой аккаунт не затронут |
| rate_limit::emails_are_limited_per_address | 5 писем на адрес в час, адрес без учёта регистра |
| rate_limit::emails_are_limited_per_ip | лимит писем `MAIL_PER_IP_PER_HOUR` с одного `X-Real-IP`; другой IP проходит |
| rate_limit::emails_are_limited_globally | общий лимит `MAIL_GLOBAL_PER_HOUR` с разных IP |
| rate_limit::account_actions_are_limited_per_user | 5 действий на пользователя (смена почты/пароля и т.п.), другой пользователь не затронут |
| rate_limit::ignores_garbage_ip_header | невалидный `X-Real-IP` игнорируется, валидный читается |

### Регистрация через OAuth — `users.rs` → [[Auth#Способы входа]]
| Файл::тест | Что проверяет |
|---|---|
| users::generated_username_is_valid | username из email (латиница с `+tag`, кириллица, длинный) всегда проходит `validate::username`; префикс `neo.anderson_` |

### Сессия и cookie — `session.rs` → [[Auth#Токены и сессии (JWT)]]
| Файл::тест | Что проверяет |
|---|---|
| session::origin_check | CSRF-проверка `Origin`: доверенные origin, совпадение с `Host`/`X-Forwarded-Host`; чужой origin и `null` отклоняются |
| session::cookie_parsing | refresh-токен читается из cookie `nexus_refresh` среди других; пустое значение → `None` |

## Тестовые данные
- **Фикстур, БД и фейков нет**: всё в памяти. Аватары: PNG 64×48 и PNG больше `MAX_SIDE` (512) собираются через `image`; мусорные байты и буфер нулей — для `not_an_image`. Лимиты: `MAX_UPLOAD_BYTES` 2 МБ, `MAX_SOURCE_SIDE` 6000, `MAX_SOURCE_PIXELS` 25 млн, `MAX_DECODE_ALLOC` 128 МБ, `RATE_UPLOADS` 10 / 600 с — в юнитах проверены только масштабирование и отказ на мусоре.
- **Лимиты частоты**: свой экземпляр лимитера на тест; заголовки `X-Real-IP` (валидный, мусор), email в разном регистре.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| validate::accepts_valid_values | `neo_1.x-y`, пароль 8 символов, https-аватар | `Ok` |
| validate::rejects_invalid_values | email без `@`, `x@localhost`, пробел; username 2 символа / кириллица; display_name 65; bio 1001; `http://`, `javascript:`, URL 501 символ | `Err` с кодом `validation` |
| rate_limit::login_attempts_… | 11 входов `Neo`/`neo` | 11-я → `TooManyRequests`, `retry_after` 89–90 |
| users::generated_username_is_valid | `neo.anderson+tag@…`, кириллический и очень длинный email | проходит `validate::username` |
| session::origin_check | `Origin: null`, чужой, совпадающий с `X-Forwarded-Host` | отказ / успех |

## Что ещё покрыть
- P1 `avatar_rejects_decompression_bomb` — PNG 10 000×10 000 с маленьким файлом: отказ до декодирования (`MAX_SOURCE_PIXELS`), без роста памяти; `PUT /auth/me/avatar`.
- P1 `avatar_rejects_over_max_upload_bytes` — 2 МБ + 1 байт → 400/413; `PUT /auth/me/avatar`.
- P1 `email_token_is_single_use_and_expires` — токен подтверждения/сброса: второй раз и после срока → 400; `POST /auth/verify-email`, `/auth/reset-password`.
- P1 `refresh_token_rotation_detects_reuse` — повторное использование старого refresh отзывает сессию; `POST /auth/refresh`.
- P1 `oauth_state_mismatch_is_rejected` — разный `state`/PKCE verifier → 400; OAuth callback.
- P2 `rate_limit_window_resets_after_ttl` — после окна счётчик сбрасывается (скользящее или фиксированное окно).
- P2 `cleanup_removes_only_expired_sessions` — `cleanup.rs` не трогает живые сессии.
- P2 `admin_role_change_cannot_demote_last_admin` — `admin.rs`; `PATCH /admin/users/{id}/role`.
- P2 `validate_counts_chars_not_bytes` — display_name из 64 эмодзи/кириллицы проходит, 65 — нет.
- P2 `username_rejects_confusables_and_zero_width` — `ad​min`, полноширинные буквы.
- P3 `generated_username_collision_gets_suffix` — два OAuth-пользователя с одинаковой частью до `@`.
- P3 `cookie_parsing_handles_quoted_and_duplicate_values`.

### Нагрузочные сценарии
- `POST /auth/login` — oha/k6, ступени 5→20→50 RPS, 2 мин: p95 < 500 мс, CPU < 180 % (argon2 m=19 МБ: 50 параллельных хешей ≈ 1 ГБ — проверить, что семафор/`spawn_blocking` не выводят за 2 ГБ).
- `POST /auth/refresh` — 200 RPS, 1 мин: p95 < 50 мс (без хеширования пароля).
- `PUT /auth/me/avatar` — 10 параллельных загрузок 2 МБ: `MAX_CONCURRENT_REENCODES=2` держит RSS < 300 МБ.

## Оценка
- **Нужны все**: дешёвые (миллисекунды), закрывают безопасность (CSRF по Origin, лимиты, хеши, XSS через `javascript:` в аватаре).
- **Дублирование**: `avatars::*` почти дословно повторяют `social::attachments::*` (тот же `reencode` в двух крейтах). Если пережатие вынести в `shared`, тесты тоже можно объединить.
- **Устаревших нет.**
- **Дыры (юнит-уровень)**: не тестируются `email_tokens.rs` (срок жизни/одноразовость токенов писем), `oauth.rs` (разбор ответа провайдеров, state/PKCE; частично закрыто `app/tests/oauth.rs`), `cleanup.rs` (чистка просроченных сессий), `admin.rs` (смена ролей). Нет теста на сброс лимита по времени (окно скользит или нет): только «упёрлись в лимит».
- **Нагрузочные кандидаты**: `POST /auth/login` и `POST /auth/refresh` (argon2/bcrypt на 2 ядрах: проверить, сколько входов в секунду выдерживает сервер и не съедает ли хеширование весь CPU; `hash_password` идёт в `spawn_blocking`).
