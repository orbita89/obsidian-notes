---
tags: [nexus, frontend, auth]
updated: 2026-12-05
---
# Frontend — авторизация

Часть [[Frontend — обзор]]. Поведение бэкенда — модуль auth ([[Backend — архитектура]]). Код: `src/lib/auth/core.ts`, `session.svelte.ts`, `oauth.ts`.

## Где токены

| | Где | Почему |
|---|---|---|
| Access (15 мин) | память + `localStorage` `nexus.access` (токен, expiresAt, профиль) | перезагрузка/новая вкладка берут его, пока >30 с жизни |
| Refresh (30 дней) | `localStorage` `nexus.refresh` | общий для вкладок |

> [!warning] Цена решения
> Не httpOnly-cookie: каталог и так рендерится без токена, WebSocket всё равно нужен access в браузере, а серверный вариант переносит гонки refresh на сервер. Зато refresh доступен скрипту — **XSS критичен**: никакого `{@html}` с пользовательским текстом (HTML баннеров проходит DOMPurify).

## Очередь обновления

Refresh одноразовый: повторное использование заменённого токена бэкенд считает кражей и отзывает **все** сессии.

```mermaid
sequenceDiagram
  participant T1 as Вкладка 1
  participant L as Web Lock nexus.auth.refresh
  participant T2 as Вкладка 2
  participant API
  T1->>L: request
  T2->>L: request (ждёт)
  L-->>T1: granted
  T1->>T1: читает refresh из localStorage внутри lock
  T1->>API: POST refresh
  API-->>T1: новая пара
  T1-->>T2: BroadcastChannel('nexus.auth'): новый access
  L-->>T2: granted → видит свежий access, не обновляется
```

1. Внутри вкладки — один promise на всех.
2. Между вкладками — `navigator.locks` (`nexus.auth.refresh`), refresh читается уже внутри lock.
3. Новый access рассылается через `BroadcastChannel('nexus.auth')`.
4. Access с остатком <30 с обновляется заранее.
5. 401 на запрос с токеном — обновить и повторить один раз.
6. Refresh → 401: сессии нет, токен удаляется во всех вкладках; 429/5xx — токен сохраняется.
7. Выход — под той же блокировкой.

Без `navigator.locks` (http не на localhost) работает только очередь внутри вкладки; прод — https. Известный край: вкладку закрыли во время refresh — следующий вход выглядит как кража (решается только на бэкенде).

## Сессия в компонентах

```ts
import { api, session, logout } from '#lib/auth/session.svelte.ts';
session.status; // 'loading' | 'guest' | 'authed'
session.user;   // UserView | null
```

Восстанавливается в фоне (`+layout.ts` → `ensureSession()`), публичные страницы не ждут.

## Защита страниц

Группа `src/routes/(protected)/`: `+layout.ts` — `ssr = false`, ждёт `ensureSession()`, гостя → `/auth/login?next=…`; `next` проверяет `safeNext()` (только свои пути). Админка дополнительно проверяет роль `admin`.

## Страницы (`src/routes/auth`, `ssr = false`)

| Путь | Что |
|---|---|
| `/auth/login` | email/username + пароль; «email не подтверждён» → повторное письмо; кнопки провайдеров |
| `/auth/register` | регистрация → «проверьте почту»; `?resend=1` |
| `/auth/verify-email?token=` | из письма: подтверждает и входит |
| `/auth/email-login` | вход по ссылке |
| `/auth/forgot-password`, `/auth/reset-password?token=` | сброс пароля (все устройства выходят) |
| `/auth/oauth/callback` | обмен кода на токены |
| `/auth/change-email?token=` | подтверждение нового email |
| `/settings`, `/settings/email`, `/settings/security`, `/settings/accounts` | профиль, email, пароль и сессии, привязка провайдеров |

**OAuth:** кнопки по `GET /oauth/providers` (в dev список пуст — кнопок нет); переход — полная навигация на `/api/v1/auth/oauth/{p}/start`, `next` хранится в `sessionStorage`.

E2E — `e2e/auth.spec.ts` (регистрация → письмо в Mailpit → вход → восстановление по refresh → выход; сброс пароля).

## Расхождения и уточнения

- Существенных расхождений `docs/auth.md` с кодом не найдено. Уточнение: кроме перечисленных в `auth.md`, в `settings/` есть ещё разделы `ai` и `chat`.
