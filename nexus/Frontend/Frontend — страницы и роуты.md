---
tags: [nexus, frontend]
updated: 2026-12-05
---
# Frontend — страницы и роуты

Часть [[Frontend — обзор]]. Как страницы становятся файлами — ниже и в [[Frontend — продакшн]].

> [!tip] Главное правило
> Публичная страница каталога, открытая хоть раз, дальше отдаётся **готовым файлом с диска**: без рендера, API и базы. Живое браузер догружает сам. Одинаково в проде и в `pnpm dev:isr`.

## Карта маршрутов (`src/routes`, по коду)

| Адрес | Что | Рендер |
|---|---|---|
| `/` | главная: афиша, новинки, лица, подборки, теги | статика (данные в `/__data.json`) |
| `/{kind}` (`films`, `series`, `books`, `games`, `paintings`) | раздел с фильтрами; баннеры | статика; фильтры/порядок — в браузере |
| `/{kind}/top` | топ раздела | статика |
| `/{kind}/{slug}` | карточка произведения | статика + ISR; книги — только `.br` по папкам |
| `/{kind}/{slug}/season-{n}` | сезон сериала | статика |
| `/{kind}/{slug}/reviews`, `/threads` | рецензии, обсуждения | SSR |
| `/{kind}/{slug}/read` | читалка книги | `ssr = false`, не статика |
| `/archive/{slug}` | фильм холодного архива | SSR |
| `/people`, `/people/{slug}` | люди, человек и работы | статика |
| `/genres`, `/tags`, `/tags/{slug}` | справочники, работы с тегом | статика |
| `/studios`, `/studios/{slug}` | студии / студия и её фильмы (порядок `?sort=` — в браузере) | `/studios/{slug}` — статика при первом заходе |
| `/awards`, `/awards/{slug}`, `/awards/{slug}/{year}` | премии, премия, церемония | статика |
| `/collections`, `/collections/all`, `/collections/{id\|slug}`, `/…/similar`, `/…/discussion` | подборки | статика (кроме `discussion`) |
| `/search?q=&kind=` | поиск (Tantivy) | SSR |
| `/u/{username}` + `reviews`, `collections`, `threads`, `stats`, `journal`, `notes`, `later`, `books`, `ai`, `followers`, `following` | профиль | SSR + личное в браузере |
| `/forum`, `/forum/{id}` | форум; **тема — заглушка «Идёт разработка»** | SSR |
| `/chat` | чат (комнаты) | SSR + браузер |
| `/about`, `/v1` | о проекте, служебная | — |
| `(protected)/feed` | лента — **заглушка** | `ssr = false` |
| `(protected)/forum/new`, `settings/*` (`accounts`, `ai`, `chat`, `email`, `security`), `ai/{id}` | личное | `ssr = false` |
| `(protected)/admin/*` | админка | `ssr = false`, роль admin |
| `auth/*` | вход, регистрация, ссылки из писем, OAuth | `ssr = false` |

Карточка — `/{раздел}/{slug}`; slug уникален во всём каталоге. Раздел не совпал с типом — 301 на правильный (query сохраняется), неизвестный slug — 404. Разделы задаются списком `KINDS` (`#lib/catalog/kinds.ts`) — новый раздел добавляется одной строкой.

## Статический адрес — одна регулярка в трёх местах

`STATIC_PAGE` в `server/isr.js`, location в `deploy/nginx.conf` (прод) и `infra/nginx.conf` в nexus_project (дев) — **менять вместе**. Сейчас в неё входят: `/people`, `/awards`, `/tags`, `/genres`, `/collections`, разделы, `/collections/{slug}[/similar]`, `/{films|series|books|games|paintings|studios|people|tags}/{slug}`, `/awards/{slug}[/{year}]` (+ `__data.json`).

Страница может быть статикой, если одинакова для всех: `+page.server.ts` + `prerender = 'auto'`, в `load` — только каталог.

## Из чего состоит готовая страница

- **HTML** — для первого захода: разметка, мета-теги, JSON-LD (`Seo.svelte`, `jsonld.ts`), минифицирован (`minifyHtml`, метки гидрации Svelte сохраняются).
- **`__data.json`** — результат `load` для переходов кликом.
- Обложка (LCP): `preload` с `fetchpriority="high"`, `width/height` из `cover_width/cover_height`, CLS = 0.
- `forPage` в `+page.server.ts` выбрасывает лишние поля (`libgen`, путь к файлу книги, keywords, ранжирование).

## Раскладка файлов

```
build/prerendered/books/id/idiot-litres.html.br          # книги: папка = 2 первых символа slug, только .br
build/prerendered/books/id/idiot-litres/__data.json.br
build/prerendered/films/dune-2021.html (+ .br, .gz)      # остальное плоско, три варианта
build/prerendered/films/dune-2021/__data.json (+ .br, .gz)
```

315 тыс. книг ≈ 4–5 ГБ на диске (блок 4 КБ).

## Кто отдаёт страницу

```mermaid
flowchart LR
  A[браузер] --> N[nginx]
  N -->|файл есть| F["отдаёт сам (X-Static: nginx)"]
  N -->|нет файла / клиент без brotli| S[Node :3000]
  S -->|файл есть| H["с диска (x-isr: hit)"]
  S -->|нет| M["рисует, сохраняет, отдаёт (x-isr: miss)"]
```

Книги: браузеру с brotli nginx отдаёт `.br` как есть; без brotli — `map $http_accept_encoding $nexus_br_suffix` даёт суффикс `.nobr`, файла нет, запрос уходит в Node, тот распаковывает. Всегда `Vary: Accept-Encoding`.

Заголовки: `Cache-Control: public, max-age=300` (`STATIC_CACHE`), `ETag` из mtime+size. Проверка: `curl -sI <адрес> | grep -i -E 'x-static|x-isr'`.

## ISR

`POST /_isr/revalidate` с `Authorization: Bearer $ISR_SECRET` — зовёт бэкенд после админской правки (`ISR_URL`, `libs/shared/src/isr.rs`, таймаут 30 с).

- `{"paths": [...]}` (до 100) — перерисовать сейчас и атомарно заменить файлы; 404/редирект → файлы удаляются; 5xx → старые остаются, ответ 502; адреса вне `STATIC_PAGE` — `skipped`.
- `{"all": true[, "kind"]}` — 202 сразу, в фоне весь каталог + всё, что на диске, по `ISR_CONCURRENCY` (8); вторая параллельно не запускается.
- Совпало байт в байт — файл не трогается (ETag прежний, 304).
- Разделы каталога (с баннерами) дополнительно перерисовываются раз в `ISR_SECTIONS_REFRESH_SEC` (600 с).
- Вручную: `pnpm revalidate /films/dune-2021`, `pnpm revalidate --all`. В админке: `/admin/books` → «Статические страницы книг».

## Предзагрузка

`src/app.html`: данные — `data-sveltekit-preload-data="tap"` (по нажатию), код — по наведению. Не `hover` для данных: проход мышкой по сетке постеров запрашивал `__data.json` каждой карточки.

## Расхождения и уточнения

- `docs/pages.md` (таблица §1): «Люди `/people/{slug}` — пока нет (SSR на запрос)». В коде `people/[slug]/+page.server.ts` имеет `prerender = 'auto'`, а `/people/...` входит в `STATIC_PAGE` — люди уже статика. Так же статикой стали разделы, теги/жанры, подборки, топы и сезоны — в `pages.md` они числятся как «нет».
- `docs/architecture.md`: «остальные (`/people/…`) — skipped» при ISR — устарело по той же причине.
- Тема форума и лента сейчас — заглушки (`Stub`), хотя `architecture.md` описывает их как рабочие.
