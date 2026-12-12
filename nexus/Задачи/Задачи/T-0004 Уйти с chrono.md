---
id: T-0004
project: nexus
type: task
status: todo
executor: ai
priority: P3
area: backend
repos: [nexus_project]
branch: T-0004-uyti-s-chrono
created: 2026-12-12
updated: 2026-12-12
done:
deploy:
source: "[[B-0001 Зелёный CI бэкенда]]"
parent:
tags: [nexus, задача]
---
# T-0004 Уйти с chrono

## Цель
Снять исключение `RUSTSEC-2026-0543` (`chrono` unmaintained) из `deny.toml`.

## Контекст
- Уязвимости нет, крейт просто больше не поддерживается. `chrono` — прямая зависимость всех модулей. Ещё он приходит через `libarx` → `epochs`, а это чужой код, сами мы его не заменим.
- Кандидаты: `jiff` или `time`. sqlx поддерживает оба (feature).
- Сначала оценить объём: `grep -rn chrono modules libs app | wc -l`.

## План
- [ ] 🤖 Оценка объёма и выбор между `jiff` и `time`, записать в журнал.
- [ ] 🧑 Решить, делаем ли сейчас. Если `libarx` всё равно тянет `chrono`, исключение останется, и выигрыш небольшой.

## Журнал
- 2026-12-12 — создана при починке CI бэкенда.

## Результат
