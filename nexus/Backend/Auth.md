---
tags: [nexus, backend, auth, модуль]
источник: .docs/backend/auth.md, libs/shared/src/auth.rs
обновлено: 2026-12-05
---

# Auth

Модуль `auth` — часть [[Backend — архитектура]] проекта [[Nexus — главная]]. URL: `/api/v1/auth`. Код: `modules/auth/` (выдача токенов), `libs/shared/src/auth.rs` (проверка токенов и ролей для всех модулей), `libs/shared/src/mail.rs` (письма). Swagger — http://localhost/docs. Статус: ✅ готов.

Отвечает за: регистрацию и вход (пароль, ссылка из письма, OAuth, dev), токены и сессии, пароли, профиль (username, имя, аватар, bio, email, провайдеры), роли, блокировку.

## Таблицы

### `users`
| Колонка | Тип | Примечание |
|---|---|---|
| `id` | uuid PK | |
| `email` | citext UNIQUE NOT NULL | без учёта регистра |
| `username` | citext UNIQUE NOT NULL | |
| `password_hash` | text | Argon2id; `NULL` — пароля нет (вход по ссылке/провайдеру) |
| `display_name` | text | до 64 символов |
| `avatar_url` | text | `/api/v1/auth/avatars/{id}` или внешний `https://…` |
| `avatar_id` | uuid | загруженный файл (имя на диске) |
| `bio` | text, CHECK ≤ 1000 | «О себе» |
| `stats_public` | bool, default false | видна ли аналитика профиля другим |
| `role` | `user_role` default `user` | `user`, `vip`, `author`, `admin` (порядок = старшинство, `role >= 'author'` в SQL) |
| `is_active` | bool default true | false — заблокирован |
| `email_verified_at` | timestamptz | NULL — вход по паролю запрещён |
| `username_changed_at` | timestamptz | смена раз в 30 дней |
| `created_at`, `updated_at` | timestamptz | триггер |

Миграции: `20261117100000_auth_profile_bio_avatar.sql` (bio, avatar, stats_public), `20261213100000_auth_role_vip.sql` (vip), `20261015120000_users_search.sql` (триграммы для админского поиска).

### Прочие
- **`avatar_uploads`** — журнал загрузок для лимита 10 / 10 мин; `id` = имя файла `<AVATARS_DIR>/<2 символа>/<id>.webp`; индекс (`user_id`, `created_at DESC`); уборка `auth::cleanup` раз в час.
- **`refresh_tokens`** — сессии: `id` (= `sid` в JWT), `user_id`, `token_hash` (SHA-256), `expires_at` (+30 дней), `revoked_at`, `replaced_by` (FK self, SET NULL), `user_agent`, `ip inet` (из `X-Real-IP`).
- **`email_tokens`** — одноразовые ссылки: `purpose` = `verify_email` (24 ч), `login` (15 мин), `reset_password` (1 ч), `oauth_login` (2 мин), `change_email` (1 ч); хранится только хеш.
- **`oauth_accounts`** — PK (`provider`, `provider_user_id`), провайдеры `google`, `github`, `yandex`.
- **`oauth_states`** — `state_hash`, `provider`, `code_verifier` (PKCE), `expires_at` (10 мин), `user_id` (задан — привязка из профиля).
- `user_interests` — **не здесь**, в social ([[Social — обзор]]).

## Способы входа

```mermaid
flowchart LR
    R[POST /register] --> M1[письмо] --> V[POST /email/verify] --> T((пара токенов))
    L[POST /login] --> T
    EL[POST /email/login] --> M2[письмо] --> ELC[POST /email/login/confirm] --> T
    OS[GET /oauth/provider/start] --> P[провайдер] --> CB[GET /oauth/provider/callback] --> FE[фронт ?code=] --> EX[POST /oauth/exchange] --> T
    D[POST /dev/login<br/>DEV_LOGIN=true] --> T
```

- Все способы ведут к одному аккаунту при совпадении email.
- Пароль: до подтверждения email `login` → 403.
- Ссылка из письма: нет аккаунта — создаётся, username генерируется (`neo.anderson_3f9a1c`), пароля нет.
- OAuth: `state` + PKCE; токены не попадают в URL (одноразовый код на 2 мин). Привязка к существующему email — только если провайдер подтвердил адрес, иначе `email_in_use`. Ошибки в `?error=`: `access_denied`, `invalid_state`, `provider_error`, `email_required`, `email_in_use`, `account_blocked`, `internal_error`. Redirect URI: `{PUBLIC_URL}/api/v1/auth/oauth/<provider>/callback`. Провайдер включается при наличии обоих `OAUTH_<P>_CLIENT_ID/SECRET`; новый OIDC-провайдер — пресет в `OAuthProviderConfig::presets()`.
- Dev login: `POST /dev/login {"login":"admin", "role":"admin"?}` — только при `DEV_LOGIN=true`, иначе 404; каждый вход — WARN в лог. В проде выключен жёстко (`DEV_LOGIN: "false"` в prod-compose).

## Токены и сессии (JWT)

| | Access | Refresh |
|---|---|---|
| Формат | JWT HS256, `JWT_SECRET` (≥ 32 символов, иначе не стартует) | 64 hex-символа |
| Срок | 15 минут | 30 дней |
| Хранение | не хранится | SHA-256 в `refresh_tokens` |
| Передача | `Authorization: Bearer` | в теле `/refresh`, `/logout` |
| Claims | `sub`, `role`, `sid`, `iat`, `exp` | — |

- **Ротация**: `refresh` выдаёт новую пару, старый отзывается с `replaced_by`.
- **Окно повтора 30 с**: повтор старого токена — не кража, выдаётся новая пара, лишние в цепочке отзываются.
- **Кража**: заменённый токен после окна → отзыв **всех** сессий пользователя. Фронт обязан сериализовать refresh между вкладками.
- Смена роли/блокировка действуют при следующем refresh (≤ 15 мин); блокировка отзывает сессии сразу.

## Роли

| Роль | Может |
|---|---|
| гость | читать каталог и форум |
| `user` | + отзывы, оценки, коллекции, ответы в темах |
| `vip` | как user + читать закрытые книги (`GET /catalog/books/{slug}/epub`) |
| `author` | + создавать форумы и темы |
| `admin` | + `/api/v1/<модуль>/admin/...` |

`user < vip < author < admin`; чтение книг — исключение из старшинства: только `vip` и `admin` (`Role::can_read_books`).

```rust
use shared::{AdminUser, AuthUser, Role};
async fn create_review(user: AuthUser, ...)            // 401 без токена
async fn create_thread(user: AuthUser, ...) { user.require(Role::Author)?; } // 403
async fn admin_action(AdminUser(admin): AdminUser, ...) // 401/403
```

## Профиль

- `PATCH /me` — `username`, `display_name` (≤ 64), `avatar_url` (только `https://`, ≤ 500), `bio` (≤ 1000), `stats_public`. Не переданное не меняется, `null`/`""` очищает; неизвестные поля → 400.
- username — раз в 30 дней (первый раз сразу); занят → 409; старые ссылки на профиль перестают работать.
- Аватар: `POST /me/avatar` (multipart, ≤ 2 МБ, перекодирование в WebP ≤ 512 px, без EXIF; 400 `not_an_image`/`file_too_large`; 429 при > 10/10 мин), `DELETE /me/avatar`, `GET /avatars/{id}` (`Cache-Control: public, max-age=31536000, immutable`). Файлы в `AVATARS_DIR` (docker: `/var/lib/nexus/avatars`), раздаёт приложение.
- `has_password` в `UserView`.
- Смена email: `POST /me/email {new_email, password}` → 202, ссылка на новый адрес (1 ч) → `POST /email/change/confirm {token}` → уведомление на старый, все сессии отзываются кроме текущей.
- Провайдеры: `GET /me/oauth`, `POST /me/oauth/{provider}` → `{url}`, `DELETE /me/oauth/{provider}`; ошибки дополнительно `already_linked`, `provider_already_linked`.
- Пароль: `POST /password/forgot` (202), `POST /password/reset` (204, все устройства разлогинены), `POST /password/change` (204, кроме текущего). 8–128 символов, Argon2id в отдельном пуле потоков.

## Эндпоинты (`/api/v1/auth/...`)

| Метод | Путь | Доступ |
|---|---|---|
| POST | `register`, `email/verify`, `email/verify/resend`, `login`, `email/login`, `email/login/confirm` | все |
| GET | `oauth/providers`, `oauth/{provider}/start`, `oauth/{provider}/callback` | все / провайдер |
| POST | `oauth/exchange`, `refresh`, `logout` | все |
| POST | `logout-all` | вошедший |
| GET / DELETE | `sessions`, `sessions/{id}` | вошедший |
| GET / PATCH | `me` | вошедший |
| POST / DELETE | `me/avatar` | вошедший |
| GET | `avatars/{id}` | все |
| POST | `me/email` | вошедший |
| POST | `email/change/confirm` | все (по ссылке) |
| GET / POST / DELETE | `me/oauth`, `me/oauth/{provider}` | вошедший |
| POST | `password/forgot`, `password/reset` | все |
| POST | `password/change` | вошедший |
| GET | `admin/users` (массив, legacy), `admin/users/page?q=&limit=&offset=` (`Page`) | admin |
| PATCH | `admin/users/{id}/role`, `admin/users/{id}/status` (себя нельзя) | admin |
| POST | `dev/login` | при `DEV_LOGIN=true` |

Коды: 400 валидация/просроченный токен/рано менять username; 401 нет токена, неверный логин, блокировка; 403 роль, `email_not_verified`; 404 (и `dev/login` выключен); 409 занято; 429 `Retry-After`.

## Защита
- Одинаковый 401 на неверный логин/пароль/блокировку, пароль проверяется и для несуществующего логина (одинаковое время). `forgot`, `resend`, `email/login` всегда 202.
- Rate limit (в памяти процесса, governor): 30/мин с IP на вход/регистрацию/письма/OAuth; 10 попыток в аккаунт, далее 1 / 90 с; 5 писем на адрес, далее 1 / 12 мин. IP из `X-Real-IP`.
- Фоновая чистка раз в час: просроченные refresh, ссылки, OAuth-states.

## Письма
dev — Mailpit (http://localhost:8025). Переменные: `SMTP_URL` (не задан — письма в лог), `MAIL_FROM`, `APP_BASE_URL` (ссылки на фронт).

## Зависимости и события
- Реализует `UserDirectory` (`by_username` — только активные; `by_ids` — включая заблокированных; `details` для страницы профиля в social).
- **Событий в EventBus не публикует** — см. [[События (EventBus)]].

## Сиды (dev)
`make seed` → `seeds/dev.sql`, пароль `password123`: `admin`, `author`, `user`, `blocked` (вход → 401). Хеш: `cargo run -p auth --example hash_password -- 'пароль'`.

## Дальше 🕓
S3/MinIO для аватаров; удаление аккаунта; VK ID.

## Расхождения и уточнения
- В LOD 2 строка `PATCH me` в таблице эндпоинтов продублирована (старое описание «username, имя, аватар»); здесь оставлена одна.
- Roadmap «Rate limiting в Redis при нескольких экземплярах» — Redis удалён из проекта; экземпляр один, лимиты в памяти (решение про слабый сервер, 2026-11-28).
