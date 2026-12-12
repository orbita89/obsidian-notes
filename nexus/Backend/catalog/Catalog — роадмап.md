---
tags: [nexus, backend, catalog, roadmap]
updated: 2026-12-05
source: .docs/backend/tantivy-roadmap.md, documents/tantivy-migration-plan.md, .docs/backend/catalog.md
---

# Catalog — роадмап

Вверх: [[Catalog — обзор]] · [[Backend — архитектура]] · [[Nexus — главная]] · См. [[Catalog — поиск (Tantivy)]]

## Фаза 1 — правила для каждого PR в `catalog` (действуют сейчас)
- **Flat First:** никаких M2M-таблиц для описательных данных (`film_genres`, `book_authors`, `entity_countries`…). Списки — `text[]`/`jsonb` в строке `entities`.
- Отдельная таблица допустима только для: данных пользователей (`reviews`, `entity_ratings`), самостоятельных сущностей со своей страницей (`people`, `studios`, `awards`), служебных данных поиска.
- Внешний сервис — ключ в `entities.external_ids`, никогда не таблица `<vendor>_*` (так удалены `entity_tmdb` и компания).
- Наследие `entity_tags`, `entity_credits`, `entity_relations` не мигрируем; при появлении копий (`genres text[]`, `credits jsonb`) — dual-write в одной транзакции.
- Любое изменение данных каталога сдвигает `entities.updated_at` (только через `UPDATE entities`).
- PK остаётся `uuid` (`uuidv7()`); в Tantivy id — терм.
- Запланированы (ещё **не** созданы): `entities.is_archived boolean`, `entities.deleted_at timestamptz` (надгробие для инкрементальной синхронизации).

## Фаза 2 — целевая архитектура (план, ≈ дек 2026)
PostgreSQL — источник правды; Tantivy — read-only денормализованный каталог (поиск, фасеты, списки, карточки).
- В Tantivy не попадают форум, комментарии, тексты рецензий, коллекции, лента; допустимы агрегаты (`rating_avg`, `reviews_count`).
- План из `documents/tantivy-migration-plan.md`: раздельные индексы `/var/lib/nexus/tantivy/{movies,movies_archive,series,…,people}`, сквозной поиск k-way merge по score (архив с весом < 1, `offset ≤ 1000`).
- Ночной sync `nexus index sync` (03:30): курсор `synced_until` в payload коммита, окно `(since − 5 мин, now]` по `updated_at`, `delete_term(id)` + запись.

### Что из этого уже сделано
| Дата | Шаг |
|---|---|
| 2026-11-17 | Книги на Tantivy (`BOOKS_INDEX_DIR`) |
| 2026-11-18 | Два слоя: Tantivy (текст, карточка, `ord`) + RAM (RoaringBitmap, сортировки, ручной порядок) |
| 2026-11-25 | **Единый** индекс `catalog` для всех видов и людей (вместо раздельных индексов из плана): номер человека — бит `PERSON_FLAG`, общие порядки, слой Б догоняет правки раз в 5 мин |
| 2026-11-26 | Поиск без PG, read-only прод с выкладкой индекса файлами, Redis убран |

> [!note] Отличие от плана
> План предполагал раздельные индексы по виду и `_archive`; реализован единый индекс + отдельный архив. Ночного инкрементального sync по `updated_at` нет — правки досылает `publish::run`, прод получает индекс выкладкой (`scripts/search-publish.sh`).

### Чек-лист готовности к Фазе 2
1. Нет новых M2M каталога. 2. Документ = одна строка `entities` без JOIN. 3. Dual-write покрыт тестами. (Полный список — в `documents/tantivy-migration-plan.md`, §6 и приложение A.)

## Открытые задачи 🕓
- Фильтры по произвольным полям `metadata` в `/entities`.
- Замер «до/после» единого индекса не снят (цель: размер ≤ суммы старых индексов, автокомплит limit 6 < 5 мс без кэша).
- Удалить мёртвые каталоги `works/`, `people_idx/` и устаревшие doc-комментарии (`search.rs`).
- Скачивание книг в читалке (`Content-Disposition`).
- Архив книг (не доделан, см. память проекта «Чистка книг»).
- Продолжение разметки кураторских тегов (`--offset 10000`).
- keep-alive между nginx и приложением (вывод бенчмарка карточек).

## Расхождения и уточнения
- Чек-лист исходного роадмапа требует «документ совпадает с Meili-документом» — Meilisearch больше нет; ориентир — `card` слоя А.
- «Поиск людей в Meilisearch» в статусе 🕓 шапки исходника — уже сделан на Tantivy (`/search/people`).
- В роадмапе «схема `catalog-1`» — текущая `catalog-5`.
