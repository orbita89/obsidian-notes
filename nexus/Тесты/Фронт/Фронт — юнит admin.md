---
tags: [nexus, tests, frontend]
updated: 2026-12-11
files: [src/lib/admin/archive.spec.ts, src/lib/admin/books-index.spec.ts, src/lib/admin/cover.spec.ts, src/lib/admin/demote.spec.ts, src/lib/admin/entity-form.spec.ts, src/lib/admin/job.spec.ts, src/lib/admin/overrides.spec.ts, src/lib/admin/ranking.spec.ts, src/lib/admin/searchMap.spec.ts, src/lib/admin/sidecar.spec.ts, src/lib/admin/slug.spec.ts]
---
# Фронт — юнит admin

Чистые функции админки (`src/lib/admin/*.ts`): форма сущности, slug, обложки, архив (вернуть/убрать), SSE-задачи публикации, ручные правки сортировок, рейтинги, карта индекса Tantivy и sidecar. Без DOM и без сети — проект vitest `server` (node). Страницы — `src/routes/(protected)/admin/*`, см. [[Frontend — архитектура#Админка|архитектура: админка]] и [[Catalog — API#Админка (`admin`)|Catalog API: админка]].

Запуск: `pnpm vitest run src/lib/admin` (или файл: `pnpm vitest run src/lib/admin/job.spec.ts`).
Тестов: **64** (`it` + `it.each` по строкам): archive 5, books-index 8, cover 4, demote 2, entity-form 17, job 9, overrides 6, ranking 3, searchMap 2, sidecar 4, slug 4.

## Покрытие

| Тест | Что проверяет конкретно | Модуль / дока |
|---|---|---|
| **archive.spec.ts** — `originalTitle` | оригинальное название только если отличается (регистр/пробелы, null, '') | `archive.ts`, [[Catalog — API#Холодный архив|архив API]] |
| `formatPopularity` | один знак после запятой, русская запятая (`1,8`, `3,0`) | `archive.ts` |
| `promoteFailure` ×4 | 404 → `gone: true` (убрать строку); 409 «slug taken»/«tmdb id» → «Уже есть на сайте» + ссылка `/films/<slug>`; 409 «archive is being rebuilt» → «пересобирается»; 503/403/сетевая ошибка → свои тексты | `archive.ts`, [[Catalog — архив и публикация#Холодный архив|холодный архив]] |
| **books-index.spec.ts** | `formatBytes` (Б/КБ/МБ), `formatDuration` (мс/с/мин с), `share` (деление на 0 → 0), `isBehind` (db_books ≠ docs или sidecar отстаёт), `isRunning` (operation без finished_at), `canMerge` (segments>1 или deleted_docs), `operationTitle` (перевод + фолбэк) | `books-index.ts`, страница `/admin/books`, [[Catalog — API#Поиск и индексы|индексы]] |
| `bookPagePath` | slug, путь, полный URL с query → `/books/<slug>`; кириллица и `/films/...` → null | `books-index.ts` |
| **cover.spec.ts** — `coverFileError` | только AVIF (по MIME или расширению в любом регистре); >10 МБ и 0 байт — ошибки | `cover.ts` |
| `coverPreview` | `?t=`/`&t=` для обхода кэша, `t=0` и null без изменений | `cover.ts` |
| `uploadCover` | мок `catalog.POST`: путь `/api/v1/catalog/admin/entities/{id}/cover`, `params.path.id`, `FormData.file` — тот самый File | `cover.ts` |
| **demote.spec.ts** | `demoteSummary` (1 / N / частично), `skipReason` (`in_use`, `not_found`, `no_tmdb`, неизвестная), `demoteError` (409 пересборка, 503, 403) | `demote.ts`, [[Catalog — API#Архив|admin архив]] |
| **entity-form.spec.ts** — `splitList` | разделители `, ; пробел`, upper для стран, lower для платформ, без повторов | `entity-form.ts` |
| `detectProvider` (it.each ×5) | youtube.com/watch, youtu.be, rutube.ru/video → провайдер; голый id и vimeo → null | `entity-form.ts` |
| `toMetadata` ×4 | только поля своего kind (у фильма нет `pages`), числа, trim, пустые трейлеры отброшены; сериал/книга (ISBN без дефисов)/игра; студии только у movie/series, награды с `year: null`, пустые убраны; пустая форма → `{}` | `entity-form.ts` |
| `fromMetadata` ×3 | round-trip form ↔ metadata (фильм, списки сериала), у книги `trailers = []` | `entity-form.ts` |
| `metadataError` ×2 | длительность >0 и целая, страны ISO-2, эпизоды ≤100000, страницы число, ≤5 трейлеров; ≤20 студий, студия ≤120, год награды ≥1880, ≤50 наград, ≤30 фактов, факт ≤1000 | лимиты = бэкенд-валидация, [[Тесты — catalog#Покрытие по эндпоинтам/темам|бэк: catalog]] |
| поля вне формы | `file`, `libgen`, `keywords` сохраняются при правке книги (регрессия — терялся файл читалки); `public_read` true/удаляется | `entity-form.ts` |
| **job.spec.ts** — `readEvents` ×3 | SSE-парсер: событие разрезано на куски; UTF-8 «Б» разрезана между байтами; `\r\n`, комментарии `: ping`, `data:` без пробела | `job.ts`, [[Catalog — архив и публикация#Публикация правок (`publish::run`)|publish::run]] |
| `applyEvent` ×2 | `plan` → все pending; `step`/`progress` обновляют свой шаг (durationMs, progress); шаг вне плана — в конец | `job.ts` |
| `runJob` ×2 | возвращает `done`, по колбэку на событие; поток без `done` → `JobInterrupted` | `job.ts` |
| `skippedIsr` ×2 | пропуск ISR: dev — спокойно, прод — предупреждение «не обновятся»; прочие шаги → null | `job.ts`, [[Frontend — продакшн|продакшн]] |
| **overrides.spec.ts** | `move` (иммутабельно, индекс за границей); `applyOverrides` (закреп на месте, исключённые убраны, закреп не из выдачи/за краем — в конец); `overridesBody` (сортировка по месту, исключённый не закрепляется); `overridesProblem` (повтор места, 1…10000); `sortsFor('book')` (без TMDB/наград, с `editorial`, нет `soon`) | `overrides.ts`, [[Catalog — API#Ручные правки сортировок (часть «Сортировок»)|ручные правки]] |
| **ranking.spec.ts** | `toBody` без `kind`/`updated_at`; `searchMix` с клампом 0…1; `partShare` (деление на 0) | `ranking.ts`, [[Catalog — API#Рейтинги и сортировки|рейтинги]] |
| **searchMap.spec.ts** | подписи файлов сегментов Tantivy (`.store`, `.idx`, sidecar-*.cols, неизвестный); `formatMicros`, `pct` с клампом | `searchMap.ts`, `/admin/search-map` |
| **sidecar.spec.ts** | `groupOf`/`describePart` по префиксам (`order:`, `facet:`, `people:`, `hints:`); `groupParts` сворачивает `people:role:*` в `people:roles`, сортирует по размеру; `formatBytes` | `sidecar.ts` |
| **slug.spec.ts** | `slugify`: транслит (щ→shch, х→kh), год, диакритика, точки → дефисы, ≤100, без хвостового `-`; `slugError` = правило бэкенда `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤100 | `slug.ts` |

## Тестовые данные

- Сети нет. Ошибки API — `new ApiError(status, message, retryAfter, code)` с текстами бэкенда (`slug is already taken`, `archive is being rebuilt, try again later`) — тексты должны совпадать с бэкендом, иначе ветки 409 молча уйдут в общий текст.
- `cover.spec`: `File` из `Uint8Array(size)`, клиент API — объект `{ catalog: { POST: vi.fn() } } as never`.
- `job.spec`: `ReadableStream` из строк/байтов, хелпер `sse(event)`; типы `SchemaJobEvent` из `#lib/api/generated/catalog.ts` (генерируются из OpenAPI).
- Граничные: 0 байт, `COVER_MAX_BYTES + 1`, 101 символ slug, 6 трейлеров, 21 студия, год 1879, `position: 0`, разрез UTF-8 посередине символа.
- Сиды/учётки не нужны.

## Что ещё покрыть

- **P1 `overrides-api.spec.ts`** — `loadOverrides`/`saveOverrides`/`entityPreview` с моком клиента: путь, параметры `kind`/`sort`, ошибка 409/403 → текст; сейчас модуль без тестов.
- **P1 `promote.svelte.spec.ts`** (проект `client`) — класс `Promotions`: тосты «возвращено/ошибка», удаление строки при `gone`, повторный клик пока запрос идёт.
- **P1 `job.spec`: обрыв сети** — `body` бросает ошибку посреди потока (не просто закрывается) → `JobInterrupted`/понятный текст; событие с битым JSON — пропуск, не падение.
- **P2 e2e админки** — форма сущности: сохранить → SSE-лог шагов до `done` (сейчас e2e `admin.spec.ts` — см. «Фронт — e2e …»); 403 для `user` на `/admin/*`.
- **P2 `entity-form`**: `metadataError` для `age_rating`, `status` сериала вне списка, ISBN с X; `fromMetadata` на неизвестном kind.
- **P3** форматтеры: единый `formatBytes` (в `books-index` — «1,5 КБ», в `sidecar` — «3.0 МБ», разная запятая) — тест на согласованность или объединить функции.

## Оценка

- Нужны: `entity-form`, `job` (SSE-парсер с разрезом UTF-8), `slug`, `archive`/`demote` — ловят реальные регрессии (терялся `metadata.file`, ветки 409). Мелкие форматтеры (`searchMap`, `sidecar`, `ranking`) — дешёвые, держать можно, ценность низкая.
- Дублей с бэком нет: лимиты `metadataError`/`slugError` повторяют серверную валидацию сознательно (UX до запроса); риск — рассинхрон, источник правды — бэкенд.
- Устаревшего (Meili) нет: всё про Tantivy/sidecar. Хрупкое: сопоставление по тексту сообщений бэкенда в `promoteFailure`/`demoteError` (лучше по `code`, как в `errors.ts`); проверки по `toMatch(/подстрока/)` переживут правку текста, точные `toBe` — нет.
- Дубль `formatBytes` в двух модулях с разным форматом.
