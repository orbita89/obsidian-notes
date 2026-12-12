---
tags: [nexus, frontend, performance]
updated: 2026-12-05
---
# Frontend — производительность

Часть [[Frontend — обзор]]. Источник — `docs/performance.md`. Цифры — brotli-файлы из `build/prerendered` (то, что реально отдаёт nginx).

## Итог оптимизации

| Страница | HTML было → стало | `__data.json` было → стало |
|---|---|---|
| `/` | 33,7 → **18,7 КБ** | ~30 → **7,1 КБ** |
| `/films` | 37,6 → **10,7 КБ** | ~33 → **4,5 КБ** |
| `/series`, `/books`, `/games`, `/paintings` | → 7,5–9 КБ | → 2,4–3 КБ |
| `/tags/drama` | сотни КБ → **9,4 КБ** | → 4,5 КБ |
| `/awards/oscar` | 50,2 → **9,9 КБ** | 49,5 → **6,1 КБ** |
| `/awards/oscar/2025` | 19,5 → 16,6 КБ | 13,5 → 10,1 КБ |
| `/genres` / `/tags` | 26,2 → 18,9 / 18,4 → 13,7 КБ | 20,7 → 12,2 / 14,0 → 8,5 КБ |
| JS карточки человека / фильма | 99,0 → 89,4 / 112,7 → 108,2 КБ | — |

Основа (Svelte + роутер) — ~33 КБ JS; меньше ~85 КБ на карточку без переделки шапки и меню не получить.

> [!important] Главное правило
> **Ответ API нельзя отдавать в статику целиком.** Всё, что вернул `load`, сериализуется дважды: в HTML (гидрация) и в `__data.json`. Мапить в форму экрана (`homeWork`, `slim`, `directoryTag`, `tileEdition`, `forPage`).

## Приёмы

- Главная (`home-page.ts`): `homeWork` без id, 12 лиц, 6 подборок × 3 обложки, только реально показываемые работы.
- Длинные списки: первая порция в статике, остальное — «Показать ещё» из браузера (`TAG_PAGE`, `AWARD_EDITIONS_SHOWN`).
- Справочники по действию — ленивый fetch с кэшем на вкладку.
- Компоненты по действию (формы, диалоги, ИИ, заметки) — `{#await import()}`, для вошедших — ещё и под `session.status === 'authed'`.
- Код реалтайма и баннеров — только там, где нужен ([[Frontend — realtime и чат]], [[Frontend — баннеры]]).
- Обложка-LCP с `preload`/`fetchpriority`, размеры из `cover_width/cover_height` (CLS = 0), остальное `lazy`.
- Предзагрузка данных по `tap`, кода — по `hover`.
- Кэш: `max-age=300` для HTML/`__data.json`, `_app/immutable` — навсегда.

## Ошибки — не повторять

1. Отдавать ответ API в `load` как есть.
2. Отдавать в статику весь список.
3. Справочник «на всякий случай» в каждой странице.
4. UUID в данных (ключи — slug или индекс).
5. Личные данные в общей статике.
6. Компонент по действию в первой загрузке.
7. Пробелы в произвольных значениях Tailwind — класс молча не генерируется.
8. CSS `filter` + `mask-image` на большой картинке — Chrome рисует «битые» тайлы.
9. Пересжатие картинок без сравнения глазами (сохранять цветовое пространство).
10. Путь `//__data.json` в ISR (главная пишет `/__data.json`).
11. Устаревшие `$types` — `npx svelte-kit sync` перед `svelte-check`.
12. Мерить старую сборку — сначала перезапустить `pnpm dev:isr`.

## Как мерить

```sh
pnpm dev:isr
find build/prerendered -name '*.br' -printf '%s %p\n' | sort -rn | head -30
node -e 'const z=require("zlib"),fs=require("fs");console.log(z.brotliDecompressSync(fs.readFileSync(process.argv[1])).toString().slice(0,2000))' build/prerendered/films/__data.json.br
pnpm lighthouse    # scripts/lighthouse.mjs
```

## Расхождения и уточнения

- Расхождений с кодом не найдено. Уточнение: замер в `performance.md` ведётся через `https://localhost` (TLS-шлюз dev), а в `architecture.md`/`README` dev-сайт — `http://localhost`; в рабочем дереве nexus_project сейчас добавляется `infra/nginx-tls-dev.conf` (не закоммичено), так что оба варианта встречаются.
