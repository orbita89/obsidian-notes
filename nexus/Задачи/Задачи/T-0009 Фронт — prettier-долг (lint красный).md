---
id: T-0009
project: nexus
type: task
status: done
executor: ai
priority: P2
area: frontend
repos:
  - nexus_web
branch: T-0009-prettier-dolg
created: 2026-12-13
updated: 2026-12-15
done: 2026-12-15
deploy: "[[D-0005 Деплой 2026-12-15]]"
source: "[[T-0008 Деплой одной кнопкой — скрипт]]"
parent:
tags:
  - nexus
  - задача
---
# T-0009 Фронт: prettier-долг (lint красный)

## Цель
`pnpm lint` во фронте зелёный на `main`, значит и CI фронта (`pnpm lint` → `pnpm check` → `pnpm api:check` → `vitest` → `build`) перестаёт падать на форматировании.

## Контекст
Вскрылось на первом прогоне деплоя одной кнопкой ([[T-0008 Деплой одной кнопкой — скрипт]], 2026-12-13): `pnpm lint` = `prettier --check . && eslint .` падает на 18 файлах. Долг уже на проде (код тот же), но CI фронта на каждый push в `main` запускает тот же линт — то есть job `check` красный не из-за логики, а из-за форматирования.

Файлы (18): `CLAUDE.md`, `docs/auth.md`, `docs/backend-tasks/journal.md`, `docs/backend-tasks/people-preview.md`, `docs/backend-tasks/sort-overrides.md`, `docs/pages.md`, `docs/performance.md`, `docs/production.md`, `docs/tauri.md`, `src/lib/admin/overrides.ts`, `src/lib/catalog/labels.spec.ts`, `src/lib/components/catalog/EntityCard.svelte`, `src/lib/components/catalog/HeroSearch.svelte`, `src/lib/components/DeleteAccountWarning.svelte`, `src/lib/components/social/CollectionItemSearch.svelte`, `src/routes/(protected)/admin/index/+page.svelte`, `src/routes/(protected)/admin/ranking/+page.svelte`, `src/routes/u/[username]/notes/+page.svelte`.

`pnpm check` (svelte-check) и `pnpm vitest --run` на этом же коде зелёные: 0 ошибок типов, 453 теста.

## План
- [ ] 🤖 Ветка `T-0009-prettier-dolg` от `origin/main`, `pnpm format`, глазами просмотреть diff (реформат механический, логику не менять).
- [ ] 🤖 `pnpm lint && pnpm check && pnpm vitest --run` зелёные.
- [ ] 🤖 Влить в `main` (`--no-ff`), запушить; проверить, что CI фронта зелёный.
- [ ] 🤖 После этого в `scripts/deploy.sh` можно ужесточить `frontend_lint`: сейчас предсуществующий долг форматирования не блокирует выкатку.

## 🧑 Что нужно от человека
- Ничего.

## Журнал
- 2026-12-13 — задача создана по итогам первого прогона деплоя.

- 2026-12-15 — долг закрыт: 15 файлов prettier + 11 ошибок eslint; `pnpm lint` зелёный на `main`. Профилактика (хук, правило, строгий режим) — в [[T-0017 Фронт — линт должен давать сигнал]].
- 2026-12-15 — закрытие долга и профилактика (проверка изменённых файлов, правило в CLAUDE.md) вынесены в [[T-0017 Фронт — линт должен давать сигнал]]; сама задача остаётся про `pnpm format`.

## Результат
- nexus_web: ветка `T-0009-prettier-dolg`, коммит `081cec5`, слияние в `main` — `d135ae4`.
- `pnpm format` — 15 файлов (docs/CLAUDE.md и компоненты); после этого вылезли **11 ошибок eslint**, которые маскировал упавший prettier (в `pnpm lint` стоит `&&`, поэтому eslint вообще не запускался): неиспользуемые пропы/переменные (`ReadButton`, `JournalFilters`, `PersonLikeButton`, `CollectionLikeButton`, `PeopleFeed`), `Map` → подавление с пояснением в `Credits`/`PeopleFeed` (локальный кэш, не состояние отрисовки), бесполезное присваивание в `TrailerStage`, `$state`+`$effect` → writable `$derived` в `JournalFilters`.
- Итог: `pnpm lint` зелёный, `pnpm check` — 0 ошибок и 0 предупреждений, тесты 77 файлов / 497 passed. Всего 24 файла, 155 вставок / 136 удалений.

