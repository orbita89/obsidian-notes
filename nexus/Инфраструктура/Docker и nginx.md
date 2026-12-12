---
tags: [nexus, инфраструктура, docker, nginx]
источник: infra/docker-compose.yml, infra/docker-compose.prod.yml, infra/nginx*.conf, infra/*.conf
обновлено: 2026-12-05
---

# Docker и nginx

Часть [[Nexus — главная]]. Прод — [[Деплой и прод]].

## Dev-compose (`infra/docker-compose.yml`)

| Сервис | Образ | Порты | Назначение |
|---|---|---|---|
| `postgres` | `postgres:18-alpine` | 5432 | БД `nexus_db` / `nexus_user`, `max_connections=100`, конфиг `infra/postgres/postgresql.conf`, том `pgdata18` |
| `app` (`nexus-app`) | `infra/Dockerfile.dev` | — (8080 внутри) | `cargo watch -x "run -p nexus"`, исходники `..:/app`, сборка в томе `/target`, `DEV_LOGIN=true`, `DB_POOL_MAX=10`, `CARGO_BUILD_JOBS=2` |
| `tools` | `Dockerfile.dev`, profile `tools` | — | тот же тулчейн для `make ci-docker`/`test-docker`/`shell`, свои тома |
| `mailpit` | `axllent/mailpit:v1.27` | 8025 UI, 1025 SMTP | ловушка писем |
| `nginx` (`nexus-gateway`) | `nginx:1.27-alpine` | 80, 443 | шлюз, статика фронта из `${WEB_DIR:-../../nexus_web}` |

Тома: `pgdata18`, `archivedata` (`/var/lib/nexus`: tantivy, archive, books-index, book-covers, epub-cache, attachments, avatars), `coverscache`, `cargo-registry`, `app-target`, `tools-*`. Книги — `${BOOKS_ARCHIVES_HOST}` → `/srv/book-archives:ro`.

> [!note] Нет Redis и Meilisearch
> Ни в dev, ни в prod-compose. Поиск — Tantivy в томе `archivedata`, кэш и блокировки — в памяти процесса.

`app` ходит к фронту за ISR через `host.docker.internal:3000` (`ISR_URL`, `ISR_SECRET`).

```mermaid
flowchart LR
    B((Браузер)) -->|:80 / :443| N[nginx]
    N -->|/api, /docs, /api-docs, /health, /ws| A[app :8080]
    N -->|SSG/ISR prerendered, _app/immutable| S[(nexus_web/build)]
    N -->|SSR fallback @web| W[nexus_web :3000 на хосте]
    N -->|/covers/ol, /wiki, /google| X[внешние CDN обложек<br/>proxy_cache covers]
    N -->|/covers/books| V[(archivedata ro)]
    A --> P[(postgres :5432)]
    A --> M[mailpit :1025]
    A -->|POST /_isr/revalidate| W
```

## nginx

Файлы: `nginx-main.conf` (основной, `worker_connections 16384`), `nginx.conf` (→ `conf.d/default.conf`, server), `proxy_common.conf`, `api_micro.conf`, `covers_cache.conf`, `nginx-tls-dev.conf` (только dev).

### Маршруты (`nginx.conf`)
| location | Куда |
|---|---|
| `/api/` | `proxy_pass $app` (адрес app переразрешается DNS Docker — пересоздание контейнера не ломает) |
| `~ /api/v1/social/entities/*/(rating\|reviews)`, `…/collections` | app + **микрокэш** `api_micro` |
| `~ ^/(docs\|api-docs\|health)` | app |
| `/_isr/` | `404` (внутренний эндпоинт фронта наружу закрыт) |
| `/ws` | app, HTTP/1.1 Upgrade, `proxy_read_timeout`/`send_timeout 3600s` → [[Realtime]] |
| `/_app/immutable/*.js\|css` | готовые `.br` при `Accept-Encoding: br`, иначе `gzip_static` |
| `/films\|series\|books\|games\|paintings\|studios\|people\|tags\|collections/<slug>` (+ `__data.json`) | prerendered-страницы с шардированием по первым символам slug |
| списки `/people`, `/tags`, `/genres`, `/films`…, `/awards/...` | prerendered |
| `/` и `/__data.json` | prerendered |
| `/` (прочее) | `build/client`, fallback `@web` → upstream `nexus_web` (`host.docker.internal:3000`, keepalive 16) |
| `/covers/books/` | файлы обложек из `BOOK_COVERS_DIR` (кэш сутки, без immutable) |
| `/covers/ol/`, `/covers/wiki/`, `/covers/google/` | прокси к Open Library / Wikimedia / Google Books с `proxy_cache covers` (2 ГБ, 90 дней) |

### Микрокэш API (`api_micro.conf`)
- Зона `api_micro` (200 МБ, inactive 30 мин), ключ `$request_uri`, только GET/HEAD.
- Игнорирует `Cache-Control` приложения; **с `Authorization` — мимо кэша и без записи**; `X-Fresh: 1` (после своего действия) — мимо кэша, но свежий ответ записывается.
- `proxy_cache_lock` (сотня промахов → один запрос), `use_stale error timeout updating`.

### Dev TLS
`nginx-tls-dev.conf` подключается через `include /etc/nginx/tls*.conf`: `listen 443 ssl; http2 on;`, самоподписанный сертификат `infra/certs-dev/localhost.{crt,key}` (не в git). Нужен, чтобы Lighthouse мерил HTTP/2 + brotli как у зрителя. В проде файла нет.

## Образы
- `infra/Dockerfile` — прод: `rust:1.98` → `debian:bookworm-slim`, ~90 МБ.
- `infra/Dockerfile.dev` — dev/tools с `cargo watch`.

## Расхождения и уточнения
- architecture.md: схема «app → Redis :6379, Meilisearch :7700» и «позже на nginx можно делать TLS и раздачу статики» — устарело: Redis/Meili нет, nginx уже раздаёт статику фронта (prerendered + immutable), dev уже с TLS/HTTP2.
- Рабочее дерево на 2026-12-05 содержит незакоммиченные правки `infra/docker-compose.yml`, `infra/nginx.conf` и новый `infra/nginx-tls-dev.conf` (порт 443, certs-dev) — описано текущее состояние файлов.
