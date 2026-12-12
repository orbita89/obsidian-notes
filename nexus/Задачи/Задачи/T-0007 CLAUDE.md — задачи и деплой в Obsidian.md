---
id: T-0007
project: nexus
type: task
status: deployed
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
- [x] Влито в `main`.
- [ ] Выкачено в `prod`.

## Журнал
- 2026-12-13 — заметка «Задачи — для ИИ»; ветка `T-0007-claude-md-obsidian`: nexus_project 63b3b7c, nexus_web defbf3b. Прямой пуш в main запрещён, поэтому через деплой.

- 2026-12-13 — новая схема: `main` = всё завершённое, `prod` = на проде. T-0007 влита в `main`; созданы `prod` (nexus_project 97e805f, nexus_web 40b3e24) и ветка B-0001 (c937770).
- 2026-12-13 — выкачено деплоем [[D-0001 Деплой 2026-12-12]]: prod = `588438d` (бэк), `09d09c4` (фронт).

## Результат
Влито в `main` (nexus_project 65183ab, nexus_web 5857730). Ждёт деплоя в `prod`.
