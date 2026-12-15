---
id: B-0009
project: nexus
type: bug
status: deployed
executor: ai
priority: P1
area: infra
repos:
  - nexus_project
branch: B-0009-path-paneli
created: 2026-12-13
updated: 2026-12-15
done: 2026-12-15
deploy: "[[D-0004 Деплой 2026-12-14]]"
auto_deploy: false
source: "[[D-0003 Деплой 2026-12-13]]"
parent:
tags:
  - nexus
  - баг
---
# B-0009 Панель не находила pnpm — деплой падал на проверках

## Баг
- **Фактически:** юнит `nexus-deployd.service` не задавал `PATH`, а у службы systemd нет пользовательского окружения. `command -v pnpm` не находил `/home/anton/.local/bin/pnpm`, и деплой, запущенный из панели, падал на шаге проверок: «✗ нет команды pnpm». В окружении Obsidian (плагин Shell commands) `~/.local/bin` тоже отсутствует.
- **Ожидалось:** деплой из панели находит pnpm и node, как в обычном терминале.

## План
- [x] 🤖 `Environment=PATH=%h/.local/bin:%h/.cargo/bin:/usr/local/bin:/usr/bin:/bin` в `scripts/deployd/nexus-deployd.service` + `make deployd-install`.

## Журнал
- 2026-12-13 — диагностика блока D-0003: в логе «✗ нет команды pnpm». Подсказка ИИ «поставить pnpm на сервере» была неверной: на проде pnpm уже есть (`/usr/bin/pnpm`, 12.26.0), и собирать там ничего нельзя — скрипт деплоя живёт на устройстве, на проде его нет.
- 2026-12-15 — юнит поправлен, панель перезапущена: PATH `/home/anton/.local/bin:…`, `pnpm` найден, страница панели 200.

- 2026-12-15 — добавлена в текущий деплой D-0004 (ветка `B-0009-path-paneli`).
- 2026-12-15 05:24 — выкачена на прод ([[D-0004 Деплой 2026-12-14]])

## Результат
- nexus_project: `scripts/deployd/nexus-deployd.service`; коммит `724fa9d` (main). Для Obsidian остаётся прописать PATH в настройках плагина Shell commands (или запускать деплой из панели/терминала).
