---
tags: [nexus, tests, frontend]
updated: 2026-12-11
files: [src/lib/social/journal.spec.ts, src/lib/social/journal.fallback.spec.ts, src/lib/social/marks.spec.ts, src/lib/social/forum.spec.ts, src/lib/social/collections.spec.ts, src/lib/social/slug.spec.ts, src/lib/social/comments.spec.ts, src/lib/social/featuredThemes.spec.ts, src/lib/social/featured-similar.spec.ts, src/lib/social/reactions.spec.ts, src/lib/social/profile.spec.ts, src/lib/social/reviews.spec.ts, src/lib/social/likes.spec.ts, src/lib/social/markdown.spec.ts, src/lib/components/ProviderButtons.svelte.spec.ts, src/lib/components/profile/JournalItemCard.svelte.spec.ts, src/lib/components/social/ReviewCard.svelte.spec.ts]
---
# Фронт — юнит social

Чистые функции соцслоя (журнал, форум, коллекции, рецензии, лайки, markdown, slug) и три Svelte-компонента в браузерном режиме vitest (`vitest-browser-svelte` + провайдер Playwright, см. `vite.config.ts`).

Запуск:
- `pnpm vitest run src/lib/social`
- `pnpm vitest run src/lib/components` (браузерный проект, нужен Chromium Playwright)

Число тестов: social — 95 `it` (100 прогонов: `timeAgo` через `it.each` ×6), компоненты — 12. Итого 107.

Связанные доки: [[Frontend — страницы и роуты#Карта маршрутов (`src/routes`, по коду)|роуты]], [[Frontend — дизайн-система|дизайн-система]], бэкенд — [[Тесты — social (рецензии, оценки, личное)]], [[Тесты — social (коллекции и модерация)]], [[Тесты — social (профиль, подписки, комментарии)]], [[Тесты — forum]], [[Юнит — social]].

## Покрытие

| Тест | Что проверяет конкретно | Модуль (ссылка) |
|---|---|---|
| journal: `matchesFilter` (3) | «Все» пропускает всё; «Лайки» — только с лайком; «Рецензии/Заметки/Позже/Оценки» по своим действиям | `social/journal.ts`, профиль → журнал |
| journal: `matchesKind`, `matchesQuery` (6) | фильтр по типу; поиск без регистра, «ё»=«е», чужое название не находится | `journal.ts` |
| journal: `journalActionLabel`, `readJournalParams` (4) | иконка+подпись на каждое действие; чтение filter/kind/q из URL; приватный фильтр у гостя → «Все»; мусор в адресе игнорируется | `journal.ts` |
| journal.fallback: `groupJournal` (5) | группировка действий по произведению, сортировка по свежей дате, отрывок рецензии, заметки/отметки скрыты от не-владельца | `journal.fallback.ts` (клиентская сборка журнала) |
| journal.fallback: `pageJournal` (2) | курсорная нарезка страниц, поиск по названию | `journal.fallback.ts` |
| marks (2) | подписи типов; `listMyMarks` бьёт `GET /users/me/marks` с видом и страницей (мок fetch) | `marks.ts`, [[Social — API]] |
| forum: сортировка, последняя страница (2) | сортировка по умолчанию «активные» не пишется в URL; новое сообщение уходит на последнюю страницу | `forum.ts`, `/forum` |
| forum: права и форма (2) | темы создают author и admin; валидация формы темы | `forum.ts` |
| forum: цитата над ответом (5) | без цитаты; исходное на странице — автор+начало+ссылка; на другой — только автор; удалённое; обрезка по слову | `forum.ts` |
| forum: `linkify` (3), `timeAgo` (1+6) | ссылки и хвостовая точка, скобки/«ёлочки», не-http; относительное время «только что… 3 дня назад», старше недели — дата | `forum.ts` |
| collections (5) | название 1–200, описание ≤2000; `moveItem` без мутации; ошибки по `code`; админские пути только в чужой особой; URL оформления https ≤2048 | `collections.ts`, `/collections` |
| slug (9) | транслит, чистка, обрезка до 100; `slugError` 3–100, формат, не UUID/служебные; `isUuid`; `buildFeaturedUrl` slug/id | `slug.ts` |
| comments (5) | `commentTarget`; `threadComments` — ответы под корнями, сиротский ответ становится корнем | `comments.ts` |
| featuredThemes (8) | `resolvePageStyle` умолчания/диапазоны/0; `normalizeAccent`, `pageAccent` + осветление тёмного; `headerMode` с фолбэком | `featuredThemes.ts` |
| featured-similar (2) | `rankSimilar`: общие произведения ×3, тема ×1, без себя, лимит | `featured.ts` |
| reactions (5) | `applyReaction` порядок/снятие/несуществующая; `isMine` | `reactions.ts` (чат/комментарии) |
| profile (10) | `canSeeStats` (гость/владелец/админ); `reputationParts`; `commentPlace` для всех видов; `byKindRows` | `profile.ts`, `/u/{username}` |
| reviews (8) | сортировка в URL; цвет оценки 7+/5+/ниже; дата по UTC (SSR=браузер); «изменено» >1 мин; `isSpoiler`; `applyVote` поставить/перенести/снять | `reviews.ts` |
| likes (5) | `likePlace` для подборки/человека/произведения/незнакомого; порядок `LIKE_FILTERS` | `likes.ts` |
| markdown (7) | `parseInline` жирный/курсив/код, ссылки, одиночные символы; `parseMarkdown` абзацы/списки/цитата, пустой текст | `markdown.ts` |
| ProviderButtons (2) | пустой список (dev) — пусто; кнопки ведут на `start` провайдера полной навигацией | [[Frontend — авторизация#Страницы (`src/routes/auth`, `ssr = false`)|OAuth-кнопки]], [[Тесты — oauth]] |
| JournalItemCard (5) | чипы действий, ссылка на карточку + год, `<details>` заметки, спойлер рецензии за кнопкой | `components/profile/` |
| ReviewCard (5) | спойлер размыт и `aria-hidden`, раскрытие по клику; «Читать полностью»; лайк/дизлайк с числами; комментарии грузятся по клику (мок fetch) и рендерятся под реакциями | `components/social/` |

## Тестовые данные

- Фабрики объектов в самих спеках (`review({...})` с `SchemaReview` из `#lib/api/generated/social.ts`, записи журнала, комментарии).
- `fetch` мокается `vi.fn`/`vi.stubGlobal` (marks, ReviewCard-комментарии); бэкенд и `make seed` не нужны.
- Фиксированное «сейчас» (`2026-10-07T12:00:00Z`) для `timeAgo` и дат рецензий.
- Граничные входы: 200/2000/2048 символов, slug 3/100, UUID, `0` в стилях, «ё», скобки вокруг URL, пустые строки.
- ReviewCard подключает `routes/layout.css` — проверка раскладки идёт на реальных стилях.

## Что ещё покрыть

- **P1** `note.svelte.ts`, `my-review.svelte.ts`, `review-votes.svelte.ts`, `watch.svelte.ts`, `marks.svelte.ts` — состояния без тестов: оптимистичное обновление и откат при 401/403/429/сети (мок fetch, `pnpm vitest run src/lib/social`).
- **P1** `collectionLoad.ts`/`collectionCache.ts` — 404 коллекции, кэш и инвалидация.
- **P2** `profile-data`/`profile-list`/`profile-viewer.svelte.ts` — приватный профиль (403), пагинация.
- **P2** Компоненты: форма рецензии (лимиты, ошибки 400), `ForumPost`/цитата, коллекция с перестановкой — доступность (клавиатура, роли), ширина 400px.
- **P3** `markdown`: вложенные/незакрытые конструкции, XSS (`javascript:` в ссылке) — сейчас проверен только `linkify` на не-http.
- **P3** `card-live.svelte.ts` — реакция на realtime-события карточки.

## Оценка

Нужны: дешёвые и стабильные, покрывают правила, которых бэкенд не проверяет (URL-параметры, SSR-даты, видимость в UI). Частичный дубль с бэкендом: валидации коллекций/slug (лимиты те же, что в `social`) — держать синхронными, иначе расхождение. `journal.fallback` — клиентская сборка журнала; если бэкенд-эндпоинт журнала стабилен, проверить, жив ли фолбэк, иначе удалить вместе с тестом. Хрупкое: ReviewCard «под реакциями, а не сбоку» — проверка геометрии зависит от CSS; тексты-селекторы на русском ломаются при правке копирайта. Meili/старых API не встречено.
