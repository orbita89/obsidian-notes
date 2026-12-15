---
id: B-0004
project: nexus
type: bug
status: deployed
executor: ai
priority: P1
area: frontend
repos:
  - nexus_web
branch: B-0004-login-next-vne-prilozheniya
created: 2026-12-13
updated: 2026-12-13
done: 2026-12-13
deploy: "[[D-0003 Деплой 2026-12-13]]"
auto_deploy: true
source: "[[T-0011 Единый админ-доступ везде и панель без токена]]"
parent:
tags:
  - nexus
  - баг
---
# B-0004 Вход с next на панель — «Нет связи с сервером»

## Цель
После входа по ссылке панели (`/auth/login?next=/admin/deploy/`) попадать в панель.

## Баг
- **Фактически:** логин проходит (`POST /auth/login` → 200), но форма показывает «Нет связи с сервером»: `goto('/admin/deploy/')` — клиентский переход SvelteKit на страницу, которой в приложении нет (её отдаёт nginx → deployd), он падает, ошибка показывается как сетевая.
- **Ожидалось:** после входа открывается панель.

## План
- [x] 🤖 `isOutsideApp()` в `src/lib/utils/redirect.ts` (`/admin/deploy`, `/docs`, `/api`) + тесты; страница входа и OAuth-callback для таких путей делают `location.replace`.
- [x] 🤖 `pnpm check`, eslint, vitest — зелёные.

## Журнал
- 2026-12-13 — найден 🧑 при входе в панель после T-0011; исправлен и влит в main.
- 2026-12-13 18:28 — выкачена на прод ([[D-0003 Деплой 2026-12-13]])

## Результат
- nexus_web: ветка `B-0004-login-next-vne-prilozheniya`, влита в main.
- Сейчас обойти можно и так: войти на http://localhost и открыть http://localhost/admin/deploy/ заново.
