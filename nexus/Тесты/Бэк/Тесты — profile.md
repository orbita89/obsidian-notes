---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/profile.rs
---
# Тесты — profile

Свой профиль в модуле auth: поля, username, аватар, смена email, пароль, удаление аккаунта. Запуск: `make test-one T=profile`. **12 тестов**. Без фикстур каталога; регистрация через `/register` + `/email/verify`, письма ловятся тестовым outbox, аватары — во временной папке. Дока: [[Auth#Профиль]], [[Auth#Эндпоинты (`/api/v1/auth/...`)]].

## Покрытие по эндпоинтам/темам

### `PATCH /me`, аватар
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| update_profile_fields | trim display_name; не переданное не меняется, null/"" очищают; bio, stats_public; http-аватар и прочие невалидные → 400; гость 401 | [[Auth#Профиль\|PATCH /me]] |
| avatar_upload_replaces_and_deletes_file | Не картинка 400 `not_an_image`, гость 401; ответ с `/api/v1/auth/avatars/…`; файл WebP 512 px, раздаётся всем; новая загрузка стирает старый файл; свой https-адрес тоже стирает файл; DELETE очищает | [[Auth#Профиль\|POST/DELETE /me/avatar, GET /avatars/{id}]] |
| username_change_is_unique_and_limited | Занят без учёта регистра 409; тот же — не смена; смена → вход по новому, старый 401, профиль social по новому; повтор раньше 30 дней 400, через 31 — можно | [[Auth#Профиль\|PATCH /me username]] |
| blocked_user_cannot_edit_profile | `is_active=false` → 401 на PATCH /me и POST /me/email | [[Auth#Защита]] |
| has_password_reflects_whether_password_is_set | `has_password` true после регистрации, false после входа по ссылке, true после forgot/reset; письмо об установке пароля | [[Auth#Профиль]], [[Auth#Способы входа]] |

### Смена email
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| change_email_confirms_new_address_and_notifies_old | Валидация 400, занят 409; 202, вторая ссылка гасит первую; до подтверждения email прежний; confirm → новый email, verified; повтор токена 400; уведомление на старый; refresh текущего устройства OK, остальных 401; вход по новому адресу | [[Auth#Профиль\|POST /me/email, /email/change/confirm]] |
| passwordless_user_must_set_password_before_email_change | Без пароля → 400 `password_not_set`, письмо не уходит | [[Auth#Профиль]] |
| email_change_requests_are_limited_per_user | Лимит на пользователя → 429 `rate_limited` | [[Auth#Защита]] |
| email_taken_before_confirmation_is_conflict | Адрес занят между запросом и подтверждением → 409; гость 401 | [[Auth#Профиль\|/email/change/confirm]] |

### Пароль и удаление аккаунта
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| password_change_notifies_by_email | 204 + письмо-уведомление | [[Auth#Профиль\|POST /password/change]] |
| delete_account_with_password_anonymizes_and_frees_email | Неверный пароль 400 `password_incorrect`; 204; строка обезличена (`@deleted.invalid`, `deleted-…`, неактивна); сессии отозваны; адрес и имя свободны | `DELETE /me` ⚠ нет в доке (Auth.md: только GET/PATCH me) |
| passwordless_account_is_deleted_by_email_link | Без пароля DELETE /me → 400 `password_not_set`; `/me/delete` 202 + письмо; до подтверждения жив; confirm 204, повтор 400 | `/me/delete`, `/me/delete/confirm` ⚠ нет в доке |

## Тестовые данные
- **Фикстур SQL нет** — пользователи создаются через `POST /auth/register` `{"email","username","password": PASSWORD}` + подтверждение `{"token": email_token(email)}`; вход `{"login","password"}`; беспарольные — через `/email/login` + `/email/login/confirm`.
- **Мок почты**: `outbox` в `AppState` (`ctx.outbox.last_to(email)`), токен из письма — `token_from_email(&text)`.
- **Аватары**: временный каталог медиа, `png(width, height)` генерирует PNG; проверяется перекодирование и удаление старого файла (`GET` старого → 404).
- **Проверки в БД**: `SELECT email::text, username::text, is_active, deleted_at ...` после удаления (`email` оканчивается на `@deleted.invalid`).

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| update_profile_fields | `display_name: "  Нео "`, `avatar_url: "https://example.com/neo.png"`, `null`, `" "`, `bio: "  Смотрю фантастику  "`, `stats_public` | trim; null/пробелы очищают |
| update_profile_fields (400) | bio 1001; display_name 65; `http://`; `javascript:alert(1)`; username `нео`, `ab`; `email`; `role: "admin"` | 400; гость 401 |
| username_change_is_unique_and_limited | `Trinity` (занят, регистр), `" the_one "` | 409; trim; старое имя не входит; лимит смены → 400 |
| change_email_confirms_new_address_and_notifies_old | без пароля, неверный, свой `NEO@`, `not-an-email`, занятый `Trinity@` | 400/400/400/400/409; 202; старый токен 400; refresh отозван 401 |
| email_change_requests_are_limited_per_user | N запросов `n{i}@example.com` | 202, затем 429 |

## Что ещё покрыть
- **P1** `password_change_wrong_current_is_rejected` — `POST /password/change` с неверным текущим → 400, сессии не тронуты.
- **P1** `password_change_revokes_other_sessions` — после смены refresh других сессий → 401, текущая работает.
- **P1** `avatar_too_large_and_rate_limited` — `POST /me/avatar` > лимита → 400 `file_too_large`; 11-я загрузка за 10 мин → 429.
- **P1** `avatar_rejects_non_image_and_svg` — SVG/HTML с `image/png` content-type, PNG-бомба (20000×20000) → 400, без OOM.
- **P1** `deleted_account_social_data_is_anonymized` — после `confirm_deletion`: рецензии/посты/чат без имени, `UserDirectory::by_ids` отдаёт заглушку.
- **P2** `confirm_email_token_is_single_use_and_expires` — повтор токена 400, истёкший 400.
- **P2** `concurrent_username_change_one_wins` — два пользователя параллельно берут `neo`: 200 + 409 (уникальный индекс citext).
- **P2** `profile_length_boundaries` — display_name 64, bio 1000, avatar_url 500 → 200; 501 → 400.
- **P2** `unicode_display_name_and_bio` — эмодзи/ZWJ: длина в символах, trim юникод-пробелов.
- **P2** `avatar_cache_headers` — `GET /avatars/{id}`: `Cache-Control` immutable, `ETag`, 304 на `If-None-Match`.
- **P2** `updated_at_bumps_on_profile_patch` — триггер `set_updated_at()`.
- **P3** `patch_me_unknown_field_is_400` — `{"foo":1}` → 400.
- **P3** `delete_avatar_when_none_is_204` — DELETE без аватара идемпотентен.

### Нагрузочные сценарии
- `POST /password/change` и логин (Argon2) — oha 5 RPS, 1 мин: CPU 2 ядер, p95 < 800 мс, память Argon2 × параллельность < 512 МБ.
- `POST /me/avatar` 2 МБ PNG: 2 RPS, 1 мин; p95 < 1,5 с, RSS < 1,5 ГБ.
- `GET /avatars/{id}`: 300 RPS (кэш nginx/ETag); p95 < 20 мс.

## Оценка
- **Нужен ли:** все ценные (безопасность аккаунта). `blocked_user_cannot_edit_profile` частично пересекается с тестами входа, но дёшев — оставить.
- **Дыры:** аватар `file_too_large` и лимит 10/10 мин (429); неизвестные поля PATCH /me → 400; лимиты длины (display_name 64, bio 1000, avatar_url 500); `/me/oauth*` (привязка провайдеров) — в этой сюите нет; `password/change` с неверным текущим паролем и отзыв других сессий; `Cache-Control` у `/avatars/{id}`; удаление аккаунта vs данные social (каскад/анонимизация в social).
- **Нагрузочные кандидаты:** не горячие; `POST /me/avatar` (перекодирование — CPU) и Argon2 в `password/change` — для стресс-теста CPU.
