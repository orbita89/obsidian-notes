---
tags: [nexus, frontend]
updated: 2026-12-05
---
# Frontend — архитектура

Часть [[Frontend — обзор]]. Бэкенд: [[Backend — архитектура]], контракты [[Catalog — API]] и [[Social — API]].

## Особенности SvelteKit 3

- Конфиг — в `vite.config.ts` (`sveltekit({ adapter })`), `svelte.config.js` нет.
- Вместо `$lib` — subpath imports `#lib/...` **с расширением** (`#lib/api/errors.ts`), заданы в `package.json` → `imports`.
- Матчеры параметров — `src/params.ts` (`defineParams`), переменные окружения — `src/env.ts` (`defineEnvVars`, `$app/env/private`), `browser` — из `$app/env`.
- Типы хуков — из `@sveltejs/kit/hooks`.

## Слои кода (`src/lib`)

| Каталог | Что |
|---|---|
| `api/` | `client.ts` (`createApi`, `publicApi`), `errors.ts` (`unwrap`, `ApiError`, `BY_CODE`), `generated/{auth,catalog,social}.ts` — типы из OpenAPI, руками не править |
| `auth/` | `core.ts` (токены, очередь refresh, без Svelte), `session.svelte.ts` (`api`, `session`, `logout`), OAuth, аватар |
| `catalog/` | разделы (`kinds.ts`), фильтры (`filters.ts`), состояние списков в URL (`url.ts`), поиск (`search.ts`), load-хелперы (`load.ts`), баннеры, премии, ИИ-подбор, JSON-LD, архив |
| `social/` | рецензии, комментарии, лайки, отметки, заметки, коллекции и особые подборки, журнал, форум, «живое» на карточке (`card-live.svelte.ts`) |
| `chat/` | состояние чата (`chat.svelte.ts`), комнаты |
| `realtime/` | WebSocket-клиент (`client.ts`), вкладки (`tabs.ts`), `realtime.svelte.ts`, `send.ts` — см. [[Frontend — realtime и чат]] |
| `reader/` | читалка EPUB (foliate-js): доступ, кэш в IndexedDB, аннотации, настройки |
| `tutor/` | ИИ-собеседник по тегам/людям (SSE) |
| `admin/` | slug-транслит, форма произведения, лог задач (`job.ts`), ранжирование, архив, карта поиска |
| `components/` | `catalog/`, `card/`, `social/`, `chat/`, `admin/`, `profile/`, `reader/`, `tutor/` + общие (`Navbar`, `Alert`, `Stub`…) |

## Схема запросов

```mermaid
flowchart LR
  B[Браузер] -->|HTML/__data.json| N[nginx]
  N -->|файл есть| D[(build/prerendered)]
  N -->|нет файла| S[server/index.js :3000]
  S -->|server.respond| K[SvelteKit SSR]
  K -->|handleFetch → BACKEND_URL| API[Rust API /api/v1]
  B -->|api / publicApi| API
  API -->|POST /_isr/revalidate| S
  S -->|пишет| D
```

## Рендеринг

| Что | Где |
|---|---|
| Карточки, студии, разделы каталога, люди, теги/жанры, премии, подборки | статика `prerender = 'auto'` + ISR ([[Frontend — страницы и роуты]]) |
| Оценки, рецензии, обсуждения, «В коллекциях», рекомендации | в браузере, лениво (`ClientSection`, `card-live.svelte.ts`) |
| Поиск, профили, форум | SSR на запрос |
| Личное: моя оценка, «Следить», отметки | догружается в браузере |
| `(protected)/*`, `auth/*`, читалка `/…/read` | только браузер (`ssr = false`) |

**Почему `+page.server.ts`, а не `+page.ts`:** только у серверного load есть `__data.json` — статический файл, который браузер берёт при переходах. **Почему `'auto'`, а не `true`:** с `true` маршрут выпадает из серверной сборки — нельзя перерисовать одну страницу или показать новую.

**Почему свой сервер, а не `node build`:** `event.fetch` к пререндеренному адресу уходит настоящим HTTP-запросом, а встроенная раздача adapter-node держит таблицу файлов со сборки. `server/index.js` рисует статические адреса через `server.respond`, остальное — стандартным `handler`.

## Данные каталога

> [!important] Правило
> Любая сортировка, фильтрация и поиск — **только через поисковый индекс Tantivy** (`GET /catalog/search`, `/search/people`, `/search/tags`…). Из PostgreSQL — только одна запись по slug (карточка, тег, студия) и обход каталога при сборке/ISR. Список из БД на dev шёл 6–8 с, из индекса — десятки мс.

- Без `SEARCH_INDEX_DIR` поиск отвечает 503; пока индекс строится, выдача пустая.
- Книжный индекс (`kind=book`): поиск по названию/автору/серии, автодополнение, `ё = е`, одна опечатка; `authors` в `EntitySummary`, фильтр `has_cover` (`cover=1`), свой набор сортировок (`BOOK_SORTS`).
- **Архив** (галочка «Архив», `archive=1`): фильмы холодного архива (Tantivy, только по названию) идут за фильмами сайта; грузится в браузере (`archive.svelte.ts`), клик → `/archive/{slug}`.
- **Набор фильтров — свой у раздела** (`filterSet` в `filters.ts`): у книг издательство и роль «Автор», у игр издатель/разработчик без титров, у картин музей и «Художник».
- **Состояние списков — в адресе** (`url.ts`): обычные `<form method="GET">`, с JS — `goto()`; пагинация `?offset=`, страница — 24 элемента.
- Load-хелперы: `orError()` (404 → страница 404), `settle()` (ошибка → `LoadError` с «Повторить»).
- `hooks.server.ts` пропускает заголовки `content-length`, `transfer-encoding`, `retry-after` (`filterSerializedResponseHeaders`) — иначе openapi-fetch падает с `load_response_header_not_serialized`.

## API-клиент

- Типы — из `../nexus_project/documents/api/{openapi,catalog,social}.json` → `src/lib/api/generated/{auth,catalog,social}.ts` (`pnpm api:types`), коммитятся; CI — `pnpm api:check`. Скрипт падает на битых `$ref` и дублях `operationId`.
- Клиенты по контракту: `api.auth`, `api.catalog`, `api.social`, пути полные: `api.social.GET('/api/v1/social/users/{username}', …)`.
- Какой брать: `api` (браузер, Bearer + refresh + повтор на 401) · `guestApi` (вход/регистрация/письма) · `publicApi(fetch, url)` (в load, публичные данные; на сервере `handleFetch` → `BACKEND_URL`).
- Ошибки: тело `{"error","code","retry_after"?}` → `unwrap()` → `ApiError { status, code, serverMessage, message }`; русский текст по `code`, для 429 — «Попробуйте через N с»; `stats_private` (403) — не ошибка.

## Админка

`(protected)/admin/` — только роль `admin` (бэкенд проверяет сам). Разделы по коду: произведения, люди, теги, пользователи, коллекции, баннеры, индексация (`/admin/index`), поиск и карта поиска, архив, книги (статика книг), ранжирование, ИИ и промпты, скрипты, чат.

- Сохранение произведения — `PATCH …/admin/entities/{id}/stream`, перестройка поиска — `POST …/admin/search/reindex/stream`: поток `JobEvent` (`plan` → `step`/`progress` → `done`), один компонент `JobLog`; поток читается через `fetch` (`parseAs: 'stream'`), т.к. `EventSource` не умеет PATCH и `Authorization`.
- Новый индекс меньше 80% текущего — шаг `check` падает, кнопка «Перестроить без проверки» (`?force=true`).
- Модерация — на месте (`ModerateButton`), очереди жалоб нет.

## Прокси и окружение

| Где | `/api` и `/ws` |
|---|---|
| `pnpm dev`, `preview` | прокси Vite → `BACKEND_URL` |
| SSR | `handleFetch` → `BACKEND_URL` |
| прод | тот же домен за nginx ([[Frontend — продакшн]]) |

У бэкенда нет CORS — поэтому всё на одном домене. Интерфейс только на русском, строки в компонентах (i18n отложен).

## Расхождения и уточнения

- `docs/architecture.md` (таблица SSR) называет «Каталог, люди, теги» SSR-страницами. В коде разделы `[kind=kind]`, `/people`, `/people/{slug}`, `/tags`, `/tags/{slug}`, `/genres`, `/awards/*`, `/collections/*`, `/[kind]/top`, сезоны — все с `prerender = 'auto'` и входят в `STATIC_PAGE` (`server/isr.js`), т.е. это статика + ISR.
- Раздел «Реалтайм» в `architecture.md` (каналы `thread:`, `entity:`, `user:me`, тосты ответов, плашка ленты) устарел: с 2026-11-27 WebSocket есть только у чата — см. [[Frontend — realtime и чат]].
- Структура `components/` в `architecture.md` неполна: есть ещё `chat/`, `profile/`, `reader/`, `tutor/`; в `lib/` — `chat/`, `reader/`, `tutor/`.
