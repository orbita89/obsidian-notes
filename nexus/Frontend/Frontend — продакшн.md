---
tags: [nexus, frontend, deploy]
updated: 2026-12-05
---
# Frontend — продакшн

Часть [[Frontend — обзор]]. Источник — `docs/production.md`, `deploy/nginx.conf`, `server/index.js`. Как устроены страницы — [[Frontend — страницы и роуты]]; бэкенд — [[Backend — архитектура]].

**Схема.** Все страницы генерируются **на локальной машине** одной сборкой, готовый `build/` целиком переносится на прод. Прод не генерирует заново: отдаёт файлы и дорисовывает одиночные страницы (новые книги, правки из админки через ISR).

```mermaid
flowchart LR
  subgraph Локально
    DB[(дамп прода)] --> BE[бэкенд с прод PUBLIC_URL]
    BE --> B["ORIGIN=https://домен pnpm build"]
    B --> R["pnpm start + revalidate --all --kind book --wait"]
  end
  R -->|rsync build/| P["/srv/nexus-web/releases/ID"]
  P --> C[current / previous симлинки]
  C --> NG[nginx + CDN origin pull]
  BEP[прод-бэкенд] -->|ISR_URL /_isr/revalidate| C
```

> [!danger] Три правила
> 1. **Сборка одна** для генерации и прода: HTML ссылается на хэшированные чанки своей сборки → на прод уезжает весь `build/`.
> 2. **Адреса продовые**: `ORIGIN` фронтенда (canonical, og:url, JSON-LD) и `PUBLIC_URL` бэкенда (обложки) при генерации = адрес прода.
> 3. **Данные продовые**: локальная БД = дамп прода (те же slug).

## Один раз: подготовка

**Сервер фронтенда:** Node 22+, `/srv/nexus-web/releases/<id>/`, симлинки `current` и `previous`; сервис `node server/index.js`:

| Переменная | Значение |
|---|---|
| `HOST`, `PORT` | `127.0.0.1`, `3000` (или адрес, видимый бэкенду) |
| `ORIGIN` | `https://<домен>` |
| `ISR_SECRET` | случайная строка, та же, что у бэкенда |
| `BACKEND_URL` | адрес API для полной пересборки |
| `ISR_CONCURRENCY` | `8` |
| `ISR_SECTIONS_REFRESH_SEC` | период перерисовки разделов (по умолчанию 600) |

**nginx** (`deploy/nginx.conf`): `map $http_accept_encoding $nexus_br_suffix` на уровне `http`; два location книг **раньше** общего location карточек; `location /_isr/ { return 404; }`; HTTPS обязателен (brotli только по HTTPS); без `open_file_cache` (ISR заменяет файлы `rename`); `previous/_app/immutable` как запасной источник чанков.

**Бэкенд** (`infra/docker-compose.prod.yml`): `ISR_URL` достижим из контейнера (`host.docker.internal:3000` или общая docker-сеть), тот же `ISR_SECRET`, `PUBLIC_URL=https://<домен>`. Проверка: `curl -s -H "Authorization: Bearer $ISR_SECRET" $ISR_URL/_isr/status` → `{"run":null}`.

**Книги (читалка):** EPUB отдаёт бэкенд (`GET /api/v1/catalog/books/{slug}/epub`) из томов `.arx` (`BOOKS_ARCHIVES_HOST`, только чтение); кэш извлечённых EPUB — том `epubcache`, предел `BOOKS_EPUB_CACHE_MB` (2048); без тома для книги — 503.

**CDN:** origin pull с nginx прода; кэш по `Vary: Accept-Encoding`; не пережимать; `/_app/immutable/*` — навсегда; `/api/*`, `/ws`, `/_isr/*` — не кэшировать; после релиза — сброс всего кэша.

## Каждый релиз

```sh
# 1. дамп прода → локальный PG; бэкенд с PUBLIC_URL=https://<домен>; индексы актуальны (/admin/books)
# 2. сборка и генерация
ORIGIN=https://<домен> PRERENDER_ENTITIES=1 pnpm build           # всё, кроме книг
ORIGIN=https://<домен> ISR_SECRET=local HOST=127.0.0.1 BACKEND_URL=http://localhost pnpm start &
ISR_SECRET=local pnpm revalidate --all --kind book --wait        # книги (часы на 315 тыс.)
# 3. проверка: нет localhost в страницах
grep -rl --include='*.html' 'localhost' build/prerendered | head
# 4. выгрузка
rsync -a build/ prod:/srv/nexus-web/releases/$ID/build/   # + package.json, lock, server, scripts
# pnpm install --prod, previous ← current, current ← $ID, systemctl restart nexus-web, сброс CDN
pnpm check-static https://<домен> 200                       # 200 случайных книг, проблем 0
```

## Как понять, откуда страница

| Заголовки | Значит |
|---|---|
| `content-encoding: br` + `x-static: nginx` | готовый файл с диска — норма |
| `x-cache: HIT` / `cf-cache-status: HIT` | из CDN — норма |
| `x-isr: miss` | нарисована сейчас, дальше с диска |
| `x-isr: hit` без `content-encoding` | клиент без brotli, Node распаковал — норма |

## Частые проблемы

| Симптом | Причина |
|---|---|
| Кнопки не работают, 404 на `/_app/immutable/…` | HTML от одной сборки, выложена другая |
| «Не удалось загрузить» в живых блоках | API недоступен по `BACKEND_URL` |
| Обложки не грузятся, canonical на localhost | генерация с `ORIGIN`/`PUBLIC_URL` = localhost |
| Мусор вместо страницы | CDN отдал `.br` клиенту без brotli |
| Правка в админке не видна | нет `ISR_URL`/`ISR_SECRET` или фронтенд недоступен из контейнера (иначе — не позже 5 мин кэша) |
| Все книги идут в Node | nginx не видит файлы: `root`, права, порядок location |

## Расхождения и уточнения

- `docs/architecture.md` («Прокси и окружение»): «Docker для фронтенда пока не делаем». В `docs/production.md` допускается «systemd или контейнер», а в рабочем дереве nexus_project правится `infra/docker-compose.yml`/`infra/nginx.conf` — конкретный способ запуска фронтенда на проде в документах не зафиксирован окончательно.
- `ISR_SECTIONS_REFRESH_SEC` не упомянут в `production.md` — добавлен по `server/index.js`.
