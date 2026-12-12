---
tags: [nexus, frontend, banners]
updated: 2026-12-05
---
# Frontend — баннеры

Часть [[Frontend — обзор]]. API — [[Catalog — API]] (`modules/catalog/src/banners.rs`, `admin/banners.rs`). Код фронтенда: `src/lib/catalog/banners.ts`, `bannerHtml.ts`, `bannerSanitize.ts`, `components/catalog/Banner*.svelte`, админка `/admin/banners`.

> [!warning] Где показываются
> **Только на страницах разделов каталога** (`/films`, `/series`, `/books`, `/games`, `/paintings` — маршрут `[kind=kind]`). Загружаются в `[kind=kind]/+page.server.ts` (`safeBanners`), рисуются `BannerCarousel` в `+page.svelte`.
> На карточках, главной, людях, студиях и т.п. баннеров нет — ни разметки, ни кода карусели, ни запроса. Не возвращать в корневой `+layout` (раньше грузились в `+layout.server.ts` для каждой страницы — теперь там пустой load).

## Модель (v2 + custom)

| Поле / понятие | Что |
|---|---|
| `kind` | `image` (картинка + заголовок), `html` (свой `content_html`; 3+ слайда-постера → «витрина постеров»), `custom` (готовая вёрстка `custom_html` «как есть»); `slides` как вид — устарел |
| `buttons` | до 3, стиль `primary` / `secondary` / `ghost`, подпись до 60 символов |
| `theme` | `default`, `halloween`, `romance`, `new-year`, `horror`, `sci-fi`, `family`, `summer` |
| `targets` | до 20 целей: страница (`home`, `films`, `series`, `books`, `games`, `paintings`, `people`), шаблон пути (`/films/*`) или «везде»; `exclude_paths` |
| период | `starts_at` / `ends_at` |

Публично: `GET /api/v1/catalog/banners?path=<путь>` — без токена, уже отфильтровано (активные, в периоде, по целям) и отсортировано; для `/admin*` — всегда `[]`. «Везде» бэкенд ограничивает главными страницами разделов.

Админка: `GET/POST /api/v1/catalog/admin/banners` (фильтры `target`, `q`, `limit`, `offset`; `page` — для совместимости), `PATCH/DELETE …/admin/banners/{id}`.

## Безопасность HTML

`content_html` бэкенд санитизирует (allowlist, ammonia); фронтенд ещё раз пропускает через **DOMPurify** (`bannerSanitize.ts`, грузится лениво). При SSR и до загрузки DOMPurify выводится только текст (`bannerHtmlText`). Пример готового баннера — `docs/banners/halloween.html`.

## Свежесть

```mermaid
flowchart LR
  A[Правка в /admin/banners] --> B[бэкенд: spawn_banner_pages]
  B -->|ISR /films /series /books /games /paintings| S[server/isr.js]
  T[таймер ISR_SECTIONS_REFRESH_SEC = 600 с] --> S
  S --> F[(films.html.br и др.)]
```

Баннеры вшиты в статику раздела, в базу при открытии страницы никто не ходит. Период показа учитывается при рендере — начало/конец срабатывают с точностью до таймера (10 мин). В статику идёт урезанный `BannerView` (без целей, приоритета, дат), пустые поля не пишутся — экономия ~60% веса.

Ошибка API или пустой список → блок не показывается, страница не падает.

## Расхождения и уточнения

- Основная часть `docs/banners.md` (раздел «API» и «Что сделать») описывает **v1**: `GET /banners?page=<page>` с 6 значениями, поля только `title/subtitle/image_url/link_url/position`, показ «вверху страниц» главной, разделов и людей. В коде — v2: запрос по `path`, виды `image/html/custom`, кнопки, темы, цели; показ только в разделах каталога (включая `paintings`). Актуален лишь верхний блок-врезка `banners.md`.
- Задачи `docs/backend-tasks/banners-v2.md` и `banners-custom-html.md` реализованы бэкендом (`custom_html`, `slides`, `targets` в `modules/catalog/src/banners.rs`).
