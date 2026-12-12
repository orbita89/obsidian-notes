---
tags: [nexus, tests, frontend]
updated: 2026-12-11
files: [src/lib/auth/core.spec.ts, src/lib/auth/oauth.spec.ts, src/lib/api/errors.spec.ts, src/lib/tauri/app-history.spec.ts, src/lib/tauri/app-target.spec.ts, server/isr.spec.js]
---
# Фронт — юнит auth, api, tauri, ISR

Фундамент фронтенда: очередь refresh-токенов и межвкладочная сессия (`auth/core.ts`), тексты OAuth, перевод ошибок API (`api/errors.ts`), переписывание адресов и история в Tauri-оболочке (`src/lib/tauri`, помечено `[TAURI]`), ISR-сервер статики (`server/isr.js`). Проект vitest `server` (node, без DOM).

Запуск: `pnpm vitest run src/lib/auth src/lib/api src/lib/tauri server/isr.spec.js`.
Тестов: **48** — auth/core 9, auth/oauth 2, api/errors 12, tauri/app-history 4, tauri/app-target 7, server/isr 14.

## Покрытие

| Тест | Что проверяет конкретно | Модуль / дока |
|---|---|---|
| **core.spec.ts** — один refresh в вкладке | 3 параллельных `accessToken()` → 1 вызов `/auth/refresh`, один токен, cookie сменилась на `r2` | `auth/core.ts`, [[Frontend — авторизация#Очередь обновления|очередь обновления]] |
| две вкладки одновременно | с общей блокировкой (`navigator.locks`) + BroadcastChannel — нет «кражи» (повтора заменённого refresh), обе вкладки залогинены | там же, [[Auth#Токены и сессии (JWT)|ротация refresh]] |
| без блокировки (контроль теста) | доказывает, что фейковый бэкенд действительно ловит повтор → `theft = true` | — |
| 401 → refresh → повтор | `authFetch` при протухшем access обновляет и повторяет **один** раз | `authFetch` |
| refresh 401 | сессия забыта: `SESSION_KEY` удалён, `user = null`, подписчик получил `null` | `init`/`forget` |
| refresh 503 | ошибка пробрасывается со `status: 503`, cookie и флаг сессии **не** теряются (не разлогинивать при сбое сервера) | — |
| гость | нет флага сессии → запросы без `Authorization`, refresh не вызывается | — |
| logout | `/auth/logout` вызван, cookie очищена, вторая вкладка разлогинена через канал | `logout` |
| миграция legacy | старый refresh из `localStorage` (`nexus.refresh`) уходит телом один раз, ключ удаляется, дальше — HttpOnly cookie | [[Frontend — авторизация#Где токены|где токены]] |
| **oauth.spec.ts** | `providerTitle` (yandex → «Яндекс», фолбэк — капитализация); `oauthErrorMessage` (`access_denied`, `provider_already_linked`, неизвестный) | `auth/oauth.ts`, [[Тесты — oauth#Вход через провайдера|бэк: oauth]] |
| **errors.spec.ts** — `translate` | известные тексты бэкенда (email not verified, email/username заняты); фолбэк по статусу (429, 5xx, прочее) | `api/errors.ts`, [[Frontend — архитектура#API-клиент|API-клиент]] |
| коды ошибок ×5 | приоритет `code` над текстом (`not_released`, `own_review`, `review_without_text`, `username_taken`, `password_not_set`); `validation` уточняется по тексту (8..128); неизвестный код (вкл. `constructor` — защита от прототипа) → фолбэк; `unwrap` кладёт `code` в `ApiError` | `errors.ts` |
| 429 ×2 | «через 80 с / 3 мин / 1 с»; срок из тела `retry_after` важнее заголовка `Retry-After`, без обоих — «Подождите немного» | `errors.ts` |
| `unwrap` ×3 | данные; ошибка → `ApiError{status, serverMessage}`; сетевой `TypeError` → `ApiError(0)` «Нет связи» | `errors.ts` |
| **app-history.spec.ts** | `step`: enter/link/goto наращивают, `popstate` двигает указатель с клампом, новый переход после «назад» отрезает «вперёд»; `shortcut`: кнопки мыши 3/4, Alt+←/→ | `tauri/app-history.ts` |
| **app-target.spec.ts** | `isRemotePath` (`/api`, `/ws`, `/covers`, `__data.json` → сайт; `/apifoo`, `/_app` → локально); `toRemote` (относительный и `tauri://` адрес → `API_ORIGIN`, чужой домен/пустой origin → null); `remoteSrcset` (только `/covers`, дескрипторы сохранены); `isLinuxDesktop`, `isMobile` по UA | `tauri/app-target.ts` |
| **isr.spec.js** — `staticFiles`/`pathOfFile` ×3 | шардирование карточек по 2 первым символам slug (`/books/be/…html`, `__data.json`), премии не шардируются; обратное преобразование, включая `.br` | `server/isr.js`, [[Frontend — архитектура#Рендеринг|рендеринг]], [[Catalog — API#Статика (ISR)|admin ISR]] |
| `minifyHtml` ×3 | сжатие пробелов с сохранением меток гидрации `<!--[-->`; переносы в `whitespace-pre-line` не склеиваются; `<script>` байт в байт (sha256 для CSP) | `minifyHtml` |
| `acceptsBrotli` | `br`, `br;q=0.5` → да; `br;q=0`, нет br, undefined → нет | — |
| `publish` / `publishBrotli` | пишет `.html` + `.br` + `.gz` во временную папку; неизменённое не перезаписывает (mtime); книги — только `.br`, старые несжатые удаляются (таймаут 20 с — brotli q11) | [[Frontend — продакшн#Как понять, откуда страница|откуда страница]] |
| `missingPaths` ×3 | только адреса без HTML, без повторов, порядок; пустые случаи; ≤64 одновременных `stat` на 300 путях | — |
| `groupOf`, `staticReadonly` | раздел по адресу (home/movie/book/person/tag/collection/award); `STATIC_PAGES_READONLY` приоритетнее `SEARCH_INDEX_READONLY` | — |

## Тестовые данные

- `core.spec`: **фейковый бэкенд** по [[Auth|контракту auth]]: одноразовый refresh, повтор заменённого → отзыв всех сессий (`theft`); cookie-«банка» `jar` читается в момент отправки; `refreshStatus` для 503. `memoryStorage`, `fakeLocks` (последовательная очередь как `navigator.locks`), `fakeChannels` (BroadcastChannel без отправителя, через `setTimeout`). Пользователь `user@nexus.local`, id `…0003`, роль `user` — совпадает с сидом бэкенда.
- `errors.spec`: ответы openapi-fetch вида `{ error, response: new Response(null, {status, headers}) }`.
- `isr.spec`: настоящая ФС в `mkdtemp(tmpdir())` (папки не удаляются), `brotliDecompressSync`; инъекция `exists` в `missingPaths`.
- `tauri`: строки UA, origin `https://nexus.example`, база `tauri://localhost/films/x`.

## Что ещё покрыть

- **P1 `createIsr` (server/isr.js:242)** — сердце ISR без тестов: POST ревалидации с неверным `ISR_SECRET` → 403, miss → рендер и запись, hit → `x-isr: hit`, отдача `.br` по `Accept-Encoding`, `withCspMeta`, `staticPage`/`HOME` регэкспы. Мок `server`/`backend` через `fetch`-заглушку.
- **P1 `core.spec`: `logoutAll`, `updateUser`, `subscribe`** при входе в соседней вкладке; refresh упал сетью (`TypeError`) — сессия не забыта; 401 после повторного refresh — не зацикливаться.
- **P1 `session.svelte.ts` / `client.ts`** — `requireAuth()` в SSR (без `window`) бросает понятную ошибку; `guestApi` без Authorization.
- **P2 `avatar.ts`** — `avatarFileError` (2 МБ, MIME), `uploadAvatar`/`deleteAvatar` — по образцу `cover.spec`.
- **P2 `errors.ts`**: 403 `bad_origin` (прокси без X-Forwarded-Host), 413, 401 без кода; полный перечень `code` из OpenAPI — тест «каждый code из схемы имеет перевод».
- **P3 `AppHistory.svelte`** (client-проект) — кнопки «назад/вперёд» disabled на краях.

## Оценка

- `core.spec` — самый ценный фронтовый юнит: защищает от реального бага «две вкладки → разлогин» (тест-контроль без блокировки доказывает, что фейк ловит кражу). Дополняет [[Тесты — auth#Refresh и сессии|бэк: refresh и сессии]], не дублирует.
- `errors.spec` нужен: контракт `code` ↔ тексты; дубль с бэком только по строкам сообщений.
- `isr.spec` — хорошая защита CSP-хэшей и шардирования; таймаут 20 с и реальная ФС — потенциально медленно под нагрузкой; temp-папки не чистятся.
- `tauri/*` — по пометке `[TAURI]` удаляются вместе с папкой при переходе на нативные приложения; пока нужны.
- Миграция legacy refresh из `localStorage` — временная; после окончания переходного периода тест и код удалить.
- Хрупкое: `setTimeout` для доставки сообщений между вкладками (`await new Promise(r => setTimeout(r))`) — зависит от одного тика.
