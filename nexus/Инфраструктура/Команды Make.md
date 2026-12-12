---
tags: [nexus, инфраструктура, make, команды]
источник: Makefile, CLAUDE.md
обновлено: 2026-12-05
---

# Команды Make

Часть [[Nexus — главная]]. Когда что запускать — [[Правила разработки]].

## Окружение
| Команда | Что делает |
|---|---|
| `make up` | поднять dev-окружение (postgres, app с hot-reload, mailpit, nginx) → [[Docker и nginx]] |
| `make down` | остановить |
| `make logs` | логи приложения (ограничивайте `--tail`) |
| `make run` | приложение локально без Docker |
| `make seed` | тестовые пользователи `seeds/dev.sql` + перестройка поиска; каталог — из TMDB (`scripts/catalog-import`) |
| `make media [MODE=check] [ARGS="--dry-run --slug dune-2021"]` | постеры и трейлеры каталога |
| `make shell` | shell в контейнере `tools` |

## Качество
| Команда | Что делает |
|---|---|
| `make fmt` | форматирование |
| `make lint` | fmt + clippy |
| `make boundaries` | модули не зависят друг от друга (`scripts/check-module-boundaries.sh`) |
| `make openapi` | контракт `documents/api/*.json` из dev-бинаря, без тестов (секунды) |
| `make deny` | уязвимости и лицензии (`cargo deny`) |

## Тесты
| Команда | Что делает |
|---|---|
| `make test-one T=<suite> [F=<test>]` | один набор `app/tests/<suite>.rs` — основной режим во время работы |
| `make test-fast` | unit + HTTP без тяжёлых (catalog, archive, auth) |
| `make test` | все тесты (нужен Postgres) — локально не гонять, идёт в CI |
| `make test-docker` | тесты в контейнере |
| `make http` | `http/*.http` против поднятого окружения (нужен `make seed`; WebSocket не умеет) |
| `make ci` | `lint boundaries test deny` |
| `make ci-docker` | `make ci` в контейнере |

> [!tip] Наборы `app/tests/`
> `admin_scripts`, `ai_providers`, `ai_tutor`, `app`, `archive`, `auth`, `awards`, `books`, `books_cassandra`, `catalog`, `catalog_index`, `chat`, `feed`, `forum`, `interests`, `media`, `oauth`, `paintings`, `people_tantivy`, `profile`, `realtime`, `seasons`, `social`, `studios`, `works_tantivy`.

## Сборка и спецзадачи
| Команда | Что делает |
|---|---|
| `make image` | prod-образ `nexus:local` → [[Деплой и прод]] |
| `make bench-books [SECONDS=5] [THREADS=1,8,32] [LIMIT=24] [PROFILE=release]` | нагрузка на поиск книг (Tantivy) |
| `make books-llm [LIMIT=5000] [ORDER=newest] [AI=slug] [YES=1] [REINDEX=1]` | чистка книг ИИ одной командой |
| `make ai CMD="list" \| CMD="add …" \| CMD="test …"` | провайдеры ИИ |

## CLI бинаря `nexus`
- `nexus search rebuild all [--force]`, `nexus search merge` — индекс Tantivy.
- `nexus media check` / `nexus media fill` — медиа.
- `cargo run -p auth --example hash_password -- 'пароль'` — хеш для сидов.

## Расхождения и уточнения
- В заметке о флейках CI упоминается «Redis must be up» — Redis удалён, для тестов нужен только Postgres.
