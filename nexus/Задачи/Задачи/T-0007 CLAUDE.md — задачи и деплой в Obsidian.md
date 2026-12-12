---
id: T-0007
project: nexus
type: task
status: done
executor: ai
priority: P2
area: docs
repos:
  - nexus_project
  - nexus_web
branch: T-0007-claude-md-obsidian
created: 2026-12-13
updated: 2026-12-13
done: 2026-12-13
deploy: "[[D-0001 Деплой 2026-12-12]]"
source:
parent:
tags:
  - задача
---
# T-0007 CLAUDE.md — задачи и деплой в Obsidian

## Цель
Claude на любом устройстве знает, что задачи и деплой ведутся в Obsidian, и где лежат правила. Раньше правила были только в локальной памяти Claude на одном компьютере.

## Готово, когда
- [x] Правила из памяти Claude перенесены в хранилище: [[Задачи — для ИИ]].
- [x] В `CLAUDE.md` обоих репозиториев есть раздел «Задачи и деплой — в Obsidian» со ссылкой на эту заметку.
- [ ] Выкачено: в `main` попадает только через деплой.

## Журнал
- 2026-12-13 — заметка «Задачи — для ИИ»; ветка `T-0007-claude-md-obsidian`: nexus_project 63b3b7c, nexus_web defbf3b. Прямой пуш в main запрещён, поэтому через деплой.

## Результат
Ветки запушены. Ждёт деплоя.
