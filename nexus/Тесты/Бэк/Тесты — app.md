---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/app.rs
---
# Тесты — app
Smoke-тесты собранного приложения и контракта: health, 404, миграции, UUID v7, OpenAPI. Запуск: `make test-one T=app`. **8 тестов** (6 async, 2 `#[test]` без БД). Часть без БД (`state_without_db`).

## Покрытие по эндпоинтам/темам
### HTTP-обвязка
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| health_returns_ok | GET /health → 200 `{"status":"ok"}` | ⚠ нет в доке |
| unknown_route_returns_404 | неизвестный путь под /api/v1/auth → 404 | [[Правила разработки#Ошибки (`shared::error`)\|ошибки]] |
| swagger_ui_and_openapi_spec_are_served | /api-docs/openapi.json, catalog.json, social.json — разделение путей по вкладкам, securitySchemes bearer; /docs/ 200 | ⚠ нет в доке |

### Схема БД
| Тест | Что проверяет | Ссылка |
|---|---|---|
| migrations_create_schema | миграции применяются, есть users/entities/reviews/collections | [[Правила разработки#Миграции]] |
| uuid_keys_default_to_v7 | все uuid-колонки с default = `uuidv7()` (≥11), вставка в tags даёт v7 и монотонные id | [[Правила разработки#sqlx 0.8 и БД]] |
| entity_credits_rejects_duplicate_role_without_character | уникальность (entity, person, role) без персонажа — unique violation | [[Catalog — таблицы]] |

### Контракт OpenAPI
| Тест | Что проверяет | Ссылка |
|---|---|---|
| openapi_spec_files_are_up_to_date | `documents/api/*.json` совпадает со сгенерированной спекой (`UPDATE_OPENAPI=1` перезаписывает) | [[Правила разработки#Документация (обязательна)]] |
| openapi_specs_are_valid_for_client_generators | все `$ref` разрешаются, `operationId` уникальны | — |

## Тестовые данные
- **Фикстуры**: нет; `test_utils::db(&nexus::MIGRATOR, &[])` — чистая БД со всеми миграциями. Прямой SQL в тесте: CTE вставляет `entities (movie, 'dune-2021', 'Дюна')` + `people ('denis-villeneuve', 'Дени Вильнёв')` + `entity_credits role='director'`, затем дубль → `is_unique_violation`.
- Схема: проверяются таблицы `users`, `entities`, `reviews`, `collections` в `information_schema`; все uuid-колонки с default — `uuidv7()` (v4 `gen_random_uuid()` уронит тест).
- HTTP: `GET /health` → 200; `GET /api/v1/auth/does-not-exist` → 404 JSON; `/api-docs/openapi.json` содержит `/api/v1/auth/login`, но не каталог; `/api-docs/catalog.json`, `/api-docs/social.json` — свои пути.

## Что ещё покрыть
- **P1** `every_table_has_updated_at_trigger` — у каждой таблицы с `updated_at` есть триггер `set_updated_at()` (запрос в `pg_trigger`).
- **P1** `foreign_keys_cascade_on_delete` — все FK к `users`/`entities` имеют `ON DELETE CASCADE` (или явный whitelist).
- **P1** `graceful_shutdown_flushes_chat_batcher` — SIGTERM/`shutdown` сигнал в `build_app`-рантайме → сообщения из `chat_batcher` в PG.
- **P1** `body_size_limit_returns_413` — тело > лимита на любой POST → 413 JSON, не обрыв.
- **P2** `all_paths_use_braces_not_colon` — в OpenAPI нет `:param`, у всех операций есть `operation_id` и `tag`.
- **P2** `openapi_snapshot_matches_documents_api` — сгенерированный spec = `documents/api/*.json` (дрейф контракта; проверка в CI без чтения агентом).
- **P2** `unknown_method_returns_405_json` — 405 в формате `{"error","code"}`.
- **P2** `invalid_bearer_on_guest_endpoint_401` — `Option<AuthUser>` эндпоинт: без заголовка 200, битый токен 401.
- **P2** `migrations_are_idempotent_on_restart` — повторный `MIGRATOR.run` не падает.
- **P3** `health_reports_db_down` — `/health` при недоступном пуле → 503.
- **P3** `cors_not_added_for_site_origin` — без Tauri-origin нет CORS-заголовков (если CORS в приложении, а не nginx).
- **Нагрузочные сценарии**: `GET /health` — oha 500 RPS 1 мин, p95 < 5 мс (базовый оверхед стека); смешанный профиль k6 (70 % каталог GET, 20 % /me, 10 % POST) 30 VU 5 мин — p95 < 200 мс, RSS процесса < 600 МБ на 2 ГБ сервере, пул PG не исчерпан.

## Оценка
- **Нужен ли**: все ценные и дешёвые; OpenAPI-тесты защищают фронт (генерация типов). `migrations_create_schema` слабый (4 таблицы) и частично перекрывается всеми DB-тестами — можно оставить как явный сигнал.
- **Устаревшее**: `entity_credits_rejects_duplicate_role_without_character` — тест схемы catalog, логичнее в `catalog.rs`.
- **Дыры**: нет проверки, что `/api-docs/realtime` (если есть) отдаётся; нет теста на CORS/лимит тела/таймауты; нет проверки, что каждый эндпоинт имеет `tag` (правило CLAUDE.md §5).
- **Нагрузка**: `/health` — базовая точка для нагрузочного baseline (RPS без БД).
