---
tags: [nexus, frontend]
aliases: [Nexus Web, Фронтенд Nexus]
repo: /home/dev/nexus_web
updated: 2026-12-05
---
# Frontend — обзор

Веб-фронтенд [[Nexus — главная]]: каталог фильмов, сериалов, книг, игр и картин и социальная сеть вокруг них. Репозиторий `/home/dev/nexus_web`, бэкенд — отдельный репозиторий `nexus_project` (Rust, REST + JSON, см. [[Backend — архитектура]]).

> [!info] Связанные заметки
> [[Frontend — архитектура]] · [[Frontend — страницы и роуты]] · [[Frontend — дизайн-система]] · [[Frontend — авторизация]] · [[Frontend — realtime и чат]] · [[Frontend — производительность]] · [[Frontend — продакшн]] · [[Frontend — баннеры]] · [[Frontend — задачи для бэкенда]]

## Стек (по `package.json`)

| | |
|---|---|
| Фреймворк | SvelteKit 3 (`@sveltejs/kit ^3`), Svelte 5 (runes), `adapter-node` |
| Язык | TypeScript 6, strict |
| Сборка | Vite 8 (`vite.config.ts`, `svelte.config.js` нет) |
| Стили | Tailwind CSS 4 + DaisyUI 5, своя тёмная тема `nexus` |
| API | `openapi-typescript` (типы) + `openapi-fetch` (клиент) |
| Прочие runtime-зависимости | `dompurify` (HTML баннеров), `foliate-js` (читалка EPUB), `html-minifier-terser` (минификация статики) |
| Проверки | prettier, eslint 10, svelte-check, vitest 4 (Node + браузер), Playwright |
| Пакеты | pnpm 12, Node ≥ 22 |

## SSR / статика / ISR — в двух словах

- Сервер **всегда рендерит как для гостя**: токены живут только в браузере ([[Frontend — авторизация]]).
- Публичные страницы каталога — `+page.server.ts` с `prerender = 'auto'`: открытая хоть раз страница дальше отдаётся **готовым файлом с диска** (nginx → `.html`/`.br`), без рендера, API и БД.
- Обновление — ISR: бэкенд после админской правки зовёт `POST /_isr/revalidate` у `server/index.js`.
- Живое (оценки, рецензии, «моё») браузер догружает сам.
- Личные страницы (`(protected)/`, `auth/`, читалка) — `ssr = false`.

Подробно: [[Frontend — архитектура]], [[Frontend — страницы и роуты]].

## Структура репозитория

```
src/routes/     маршруты (см. «страницы и роуты»)
src/lib/        api, auth, catalog, social, chat, realtime, reader, admin, tutor, components, utils
src/params.ts   матчер kind: films | series | books | games | paintings
src/env.ts      переменные окружения (BACKEND_URL)
server/         index.js (прод-сервер), isr.js (ISR + раскладка файлов)
scripts/        api-types, revalidate, check-static, lighthouse, search-load, seed-collections
deploy/         nginx.conf (пример прод-конфига)
e2e/            Playwright против живого бэкенда и Mailpit
docs/, plans/   документация и задачи бэкенду
```

## Команды

| Команда | Что делает |
|---|---|
| `pnpm dev` | Vite с HMR на :5173, прокси `/api` и `/ws` на бэкенд (`BACKEND_URL`, по умолчанию `http://localhost`) |
| `pnpm dev:isr` | «как прод»: сборка (`PRERENDER_ENTITIES=0`) + `node server/index.js` на :3000; сайт — http://localhost через nginx-шлюз nexus_project |
| `pnpm serve` | тот же сервер без пересборки |
| `pnpm build` / `pnpm start` | сборка со статикой в `build/prerendered` / прод-сервер с ISR |
| `pnpm revalidate <адреса>` / `--all` | перерисовать страницы на сервере (`ISR_SECRET`) |
| `pnpm check-static`, `pnpm lighthouse` | проверка, что страницы отдаются с диска; замер Lighthouse |
| **`pnpm verify`** | **всё, что проверяет CI**: `lint` → `check` → `vitest --run` → `build` → `playwright test` |
| `pnpm lint` / `pnpm format` | prettier + eslint |
| `pnpm check` | svelte-check, предупреждения = ошибки |
| `pnpm api:types` / `api:check` / `api:sync` | генерация типов из `../nexus_project/documents/api/*.json` / сверка в CI / `make openapi` в бэкенде + генерация |

> [!warning] Правила агента (CLAUDE.md фронтенда)
> - Тест-раннеры (vitest, playwright) агент сам не запускает — только пишет тесты; проверка — `tsc`/линтер.
> - Не читать `.env*`, `node_modules/`.
> - Стрелки на полосах прокрутки скрыты в `src/routes/layout.css` — не возвращать.
> - Бэкенд из фронтенда не правим: недостающее — в `docs/backend-questions.md` / `docs/backend-tasks/`.

## Dev-окружение

- Бэкенд: `cd ../nexus_project && make up && make seed`.
- Тестовые пользователи: `admin`, `author`, `user`, пароль `password123`.
- Письма — Mailpit http://localhost:8025; чтобы ссылки из писем вели на фронтенд, бэкенду нужен `APP_BASE_URL=http://localhost:5173`.
- E2E: бэкенд ограничивает вход (10 попыток на аккаунт, 30/мин с IP) — не логиниться в цикле или в `beforeEach`.
- CI — GitHub Actions: проверки, unit, сборка, сверка типов; отдельная задача — бэкенд из docker compose + e2e.

## Расхождения и уточнения

- В `docs/architecture.md` матчер `kind` описан как `films | series | books | games`; в коде (`src/params.ts`) есть и `paintings`.
- `README` не упоминает `pnpm dev:isr`/`serve`/`check-static`/`lighthouse`/`api:sync` в полном виде — добавлено по `package.json`.
- `docs/README.md` ссылается на Meilisearch как на архив: поиск целиком на Tantivy (Meilisearch удалён), это верно; старые задачи в `plans/` всё ещё пишут «через Meilisearch» — устарело.
