---
id: T-0003
project: nexus
type: task
status: todo
executor: ai
priority: P3
area: backend
repos: [nexus_project]
branch: T-0003-jsonwebtoken-12
created: 2026-12-12
updated: 2026-12-12
done:
deploy:
source: "[[B-0001 Зелёный CI бэкенда]]"
parent:
tags: [nexus, задача]
---
# T-0003 Переход на jsonwebtoken 12

## Цель
Убрать из `deny.toml` исключения `RUSTSEC-2026-0387` (`crypto-bigint`) и `RUSTSEC-2026-0620` (`curve25519-dalek`), а заодно старое `RUSTSEC-2023-0071` (`rsa`), если получится.

## Контекст
- Все три приходят из `jsonwebtoken` 11 с фичей `rust_crypto`. JWT у нас только HS256, поэтому уязвимый код не вызывается. Риск низкий, но исключения копятся.
- Обновление мажорное, а это авторизация (`libs/shared/src/auth.rs`). Нужны тесты `auth`, `oauth` и юнит-тесты `shared`.
- Посмотреть, можно ли в 12-й версии включить только HMAC без RSA/ECDSA/EdDSA.

## План
- [ ] 🤖 Обновить `jsonwebtoken` до 12, поправить API.
- [ ] 🤖 `cargo deny check` без трёх исключений, `make lint`, тесты `auth`/`oauth`/`shared`.
- [ ] 🤖 Обновить [[Тесты — инфраструктура]] (CI-журнал) и [[Auth]].

## Готово, когда
- [ ] Исключений по JWT в `deny.toml` нет, CI зелёный.

## Журнал
- 2026-12-12 — создана при починке CI бэкенда.

## Результат
