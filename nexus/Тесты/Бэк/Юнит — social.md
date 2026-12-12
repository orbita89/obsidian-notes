---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: modules/social/src (юнит, #[cfg(test)])
---
# Юнит — social

Юнит-тесты крейта `social`: валидация, расчёты, разбор упоминаний, поиск по подборкам (Tantivy во временном каталоге). Запуск: `cargo test -p social --lib`. **26 тестов** в 12 файлах. БД не нужна; фейков нет.
HTTP и БД проверяют `app/tests/social.rs`, `chat.rs`, `forum.rs`, `interests.rs`.

## Покрытие по темам

### Чат → [[Social — чат]]
| Файл::тест | Что проверяет |
|---|---|
| chat::mentions_are_parsed_once_and_lowercased | `@Alice @bob` → `alice, bob`; дубли схлопываются; дефис обрывает имя; `_` допустим — [[Social — чат#Упоминания]] |
| chat::at_inside_a_word_is_not_a_mention | `mail@example.com` — не упоминание, `(@bob)` — упоминание |
| chat::empty_and_overlong_mentions | `@ `, `@@` — пусто; длинное имя обрезается до `MAX_USERNAME` |
| chat_batcher::batch_keeps_latest_read_per_user_and_room | в пачке отметок «прочитано» для пары (user, room) остаётся самая новая, даже если старая пришла позже — [[Social — чат#Пакетная запись (chat_batcher)]] |
| attachments::reencodes_to_webp_and_keeps_small_images_as_is | вложение пережимается в WebP, малые размеры сохраняются — [[Social — чат#Вложения]] |
| attachments::downscales_long_side | уменьшение по длинной стороне до `MAX_SIDE` |
| attachments::rejects_everything_that_is_not_an_image | не картинка → код `not_an_image` |
| rooms::reserved_slugs_are_rejected_for_users_and_allowed_for_admin | зарезервированный slug `general` нельзя пользователю, можно админу — [[Social — чат#Свои комнаты и жалобы]] |
| rooms::slug_and_title_are_validated | неверный slug, пустое название → ошибка; обрезка пробелов, пустое описание → `None` |
| dm::pair_is_canonical | пара собеседников ЛС упорядочена (a,b) = (b,a) — одна комната на пару — [[Social — чат#Личные переписки]] |
| dm::policy_round_trip | политика ЛС `All/Following/None` пишется и читается из БД; нет строки → `All` |

### Подборки (коллекции) → [[Social — лента и подборки#Коллекции]]
| Файл::тест | Что проверяет |
|---|---|
| collections::reorder_requires_every_item_once | новый порядок элементов: каждый ровно один раз, без лишних и пропусков (→ 400) |
| collection_search::typo_description_delete_and_order | поиск подборок в Tantivy: опечатка в названии, поиск по описанию, при равной оценке свежие выше, удаление скрытой подборки из индекса |
| isr::ordinary_collection_has_no_static_pages | обычная подборка не вызывает ревалидацию статики — [[Social — лента и подборки#Статика подборок (ISR, 2026-11-28)]] |
| isr::slug_change_republishes_old_and_new | смена slug ревалидирует старые и новые `/collections/{slug}`, `/similar`, `/collections`, `/` |
| slug::titles | транслит названия в slug (`Ёлки` → `elki`), короткие/пустые дополняются `-collection`, длина ≤ `MAX_SLUG-4` |
| slug::validation | отказ: `ab`, верхний регистр, `--`, кириллица, зарезервированные `featured`/`by-slug`, UUID, > 100 символов |

### Оценки и статистика → [[Social — API]]
| Файл::тест | Что проверяет |
|---|---|
| reviews::empty_summary | пустая сводка отзывов: нет среднего, распределение из 10 нулей |
| reviews::average_is_rounded_to_tenths | среднее округляется до десятых (половина вверх), распределение по 10 ячейкам |
| stats::empty_summary_has_no_average | то же для `stats::summary` |
| stats::average_is_rounded_to_one_decimal | то же для `stats::summary` |
| stats::out_of_range_rating_is_ignored | оценки 0 и 11 не роняют расчёт и не учитываются |
| stats::counts_fill_only_known_kinds | счётчики отметок (`done`, `later`) и реакций: незнакомые эмодзи не попадают в фиксированный объект |

### Валидация → [[Social — API]]
| Файл::тест | Что проверяет |
|---|---|
| validate::strings | обязательные/необязательные строки: обрезка, пустые, лимит длины в символах |
| validate::emojis | реакция — ровно один эмодзи (включая ZWJ-последовательности, флаги, модификаторы кожи); текст, два эмодзи, `:fire:`, хвосты → ошибка |
| validate::ratings | оценка 1–10 или `None`; 0, 11, отрицательные → ошибка |

## Тестовые данные
- **Фикстур и фейков нет** (юниты). `collection_search` строит Tantivy-индекс во временном каталоге (подборки с опечаткой в названии, описанием, равной оценкой и скрытым флагом). `dm::policy_round_trip` — единственный, кто трогает строку политики (через `test_utils::db`).
- **Фейк в HTTP-сюите**: `FakeEntities` (impl `EntityDirectory`) в `app/tests/social.rs` подменяет `ctx.state.entities` — в юнитах аналогов нет.
- **Лимиты**: `MAX_REVIEW_BODY` 10 000, `MAX_COLLECTION_TITLE` 200, `MAX_COLLECTION_DESCRIPTION` 2 000, `MAX_NOTE` 1 000, slug 3..100.

| Тест | Данные на входе | Ожидаемо |
|---|---|---|
| chat::mentions_… | `@Alice @bob @alice`, `@a-b`, `@a_b` | `alice, bob`; `a`; `a_b` |
| chat::at_inside_a_word… | `mail@example.com`, `(@bob)` | нет; `bob` |
| validate::emojis | `👍`, `👨‍👩‍👧`, `🇷🇺`, `👍🏽`; `ok`, `👍👍`, `:fire:`, `👍 ` | `Ok`; `Err` |
| validate::ratings | 1, 10, None; 0, 11, -1 | `Ok`; `Err` |
| slug::titles | `Ёлки`, `""`, `ab`, 300 символов | `elki`, `*-collection`, ≤ 96 |
| slug::validation | `ab`, `ABC`, `a--b`, `ёлки`, `featured`, UUID, 101 символ | `Err` |
| stats::out_of_range_rating_is_ignored | оценки 0, 11 | не считаются |

## Что ещё покрыть
- P1 `chat_batcher_flushes_on_50_messages` — 50 сообщений → одна запись в PG без ожидания 1 с.
- P1 `chat_batcher_flushes_after_one_second` — 1 сообщение появляется в БД ≤ 1,1 с.
- P1 `chat_batcher_flush_on_shutdown_persists_pending` — SIGTERM/`flush()` перед выходом записывает очередь.
- P1 `rest_history_calls_flush_first` — `GET /social/chat/{room}/history` видит только что отправленное по WS.
- P1 `chat_event_data_is_ids_only_except_message_created` — все события social, кроме `chat.message.created`, содержат только id.
- P2 `events_not_published_on_rollback` — ошибка в транзакции (FK к удалённой сущности → 404) → в шине ничего.
- P2 `chat_batcher_survives_db_error_and_retries` — ошибка PG не теряет всю пачку молча (или логируется).
- P2 `validate_strings_limit_in_chars_for_emoji` — 10 000 эмодзи в рецензии проходят, 10 001 — нет.
- P2 `collections_reorder_rejects_duplicates_and_foreign_items` — `PUT /social/collections/{slug}/items/order`.
- P2 `reviews_summary_matches_stats_summary` — пока дубль не удалён: одинаковый результат на одних данных.
- P2 `dm_policy_following_blocks_strangers` — `POST /social/dm/{username}`.
- P3 `mentions_ignore_code_and_urls` — `https://x.com/@bob`.
- P3 `slug_titles_transliterate_all_cyrillic_letters` — property-тест по алфавиту.

### Нагрузочные сценарии
- WS `chat.send` — k6/скрипт на базе `scripts/ws-load.mjs`: 200 пользователей × 1 сообщение/с, 5 мин; метрики: глубина очереди batcher, задержка до записи в PG p95 < 1,5 с, RSS < 1,2 ГБ.
- `GET /social/chat/{room}/history` — oha 100 RPS: p95 < 100 мс (включая `flush()`).
- `GET /social/feed` (курсор) — 50 RPS, глубина 10 страниц: p95 < 200 мс.
- Поиск подборок — 30 RPS: p95 < 100 мс.

## Оценка
- **Ценные**: `chat_batcher`, `mentions`, `validate::emojis`, `slug::validation`, `isr::*`, `collection_search` — логика, которую через HTTP проверять долго.
- **Дублирующие**: `reviews::empty_summary`/`average_is_rounded_to_tenths` ≈ `stats::empty_summary_has_no_average`/`average_is_rounded_to_one_decimal`: две почти одинаковые функции `summary` в двух файлах. Стоит проверить, не устарела ли одна из них (если `reviews::summary` больше не вызывается, удалить её вместе с тестами). `attachments::*` = копия `auth::avatars::*`.
- **Устаревших и заглушек нет.**
- **Дыры**:
  - `chat_batcher` — только 1 тест на слияние отметок; не проверены сброс по 50 сообщениям / 1 с, `flush()` перед REST, запись при SIGTERM (ключевое решение «Слабый сервер, чат пачками»). Нужен хотя бы один `#[tokio::test]` с БД (через `test_utils::db`) на flush.
  - Без юнитов: `follows`, `likes`, `marks`, `votes`, `reputation`, `posts/threads/comments`, `notes`, `annotations`, `me_state`, `profiles` — покрытие только HTTP-сюитами (проверить в их заметках).
  - Поиск по сообщениям `GET /chat/search` (`websearch_to_tsquery`): юнит-теста нет, проверить в `app/tests/chat.rs`.
  - События (`events.rs`, ids-only `data`): ни один юнит не проверяет, что `Event.data` не содержит текстов (правило 3 CLAUDE.md).
- **Нагрузочные кандидаты**: отправка в чат (`chat.send` по WS + batcher: сколько сообщений/с до роста очереди), `GET /chat/{room}/history`, лента `GET /feed` (курсор), поиск по подборкам.
