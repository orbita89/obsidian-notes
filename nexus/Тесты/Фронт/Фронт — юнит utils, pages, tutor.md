---
tags: [nexus, tests, frontend]
updated: 2026-12-11
files: [src/lib/utils/hover-preload.spec.ts, src/lib/utils/legacy-storage.spec.ts, src/lib/utils/md5.spec.ts, src/lib/utils/redirect.spec.ts, src/lib/pages/downloads.spec.ts, src/lib/tutor/sse.spec.ts]
---
# Фронт — юнит utils, pages, tutor

Утилиты (`src/lib/utils`), страницы сайта (`src/lib/pages`) и ИИ-репетитор (`src/lib/tutor`): безопасный редирект после входа, бюджет предзагрузки при наведении, чистка старого localStorage, md5, определение платформы для `/downloads`, SSE-парсер стрима репетитора.

Запуск: `pnpm vitest run src/lib/utils src/lib/pages src/lib/tutor`.
Тестов: **12** (utils 10, pages 1, tutor 1).

## Покрытие

| Файл / describe | Что проверяет конкретно | Модуль (дока) |
|---|---|---|
| `redirect` safeNext (2) | пропускает пути сайта; внешние адреса, `//host`, пустое — отбрасывает (open redirect) | `redirect.ts` → [[Frontend — авторизация]] |
| `redirect` loginUrl (1) | `?next=` сохраняет путь с параметрами | `redirect.ts` |
| `hover-preload` PreloadBudget (2) | не больше лимита за окно, затем пауза; старые выходят из окна | `hover-preload.ts` → [[Frontend — страницы и роуты#Предзагрузка\|предзагрузка]] |
| `hover-preload` preloadableHref (3) | своя страница с query — да; чужой сайт, админка, download, `target=_blank`, отключено, якорь той же страницы — нет | `hover-preload.ts` |
| `legacy-storage` (1) | удаляет старые ключи голосов/отметок/реакций, остальное не трогает | `legacy-storage.ts` |
| `md5` (1) | эталоны RFC 1321 и UTF-8 | `md5.ts` (Wikimedia-пути в `image-size`) |
| `downloads` detectPlatform (1) | Android, Linux, Windows, macOS, iOS, прочее по User-Agent | `pages/downloads.ts` → `/downloads` (Tauri) |
| `tutor` SseParser (1) | события по кускам, недописанный хвост ждёт, `:` keep-alive пропускается, `\r\n` | `tutor/sse.ts` → `/ai/[id]`; бэкенд: [[Тесты — ai_tutor]] |

## Тестовые данные

- Только строки и литералы: User-Agent'ы, URL, куски SSE. Без моков fetch, без бэкенда и учёток.
- `legacy-storage`: хранилище-заглушка в памяти. `PreloadBudget`: время передаётся аргументом, без таймеров.

## Что ещё покрыть

- **P1** `tutor/api.spec.ts` — стрим с бэкенда: обрыв соединения, 401/429, событие `error`, отмена через AbortController.
- **P1** `pages/site-pages.spec.ts` / `pages/load.ts` — 404 неизвестного slug, встроенные `about`/`apps`; бэкенд-сторона `GET /pages/{slug}` в [[Тесты — catalog]].
- **P2** `utils/client-errors.ts` — отправка клиентских ошибок: дедуп, лимит, без падения при сетевой ошибке.
- **P2** `utils/when-visible.ts`, `utils/near.svelte.ts` — с замоканным IntersectionObserver.
- **P3** `SitePageBody.svelte` — рендер и санитайз HTML страницы; `detectPlatform` для iPad (Macintosh + touch) и ARM Linux.

## Оценка

- Все нужны и дёшевы; `redirect` — защита от open redirect, самый ценный.
- Дублей нет. Устаревшее: `legacy-storage` — миграционная чистка, удалить вместе с модулем, когда старых клиентов не останется.
- Хрупкость низкая; `detectPlatform` и `SseParser` — по одному `it` с цепочкой `expect`, лучше разбить на `it.each`.
