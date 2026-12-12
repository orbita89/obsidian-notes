---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/release.rs
---
# Тесты — release

Релизы (`nexus::release`, `/api/v1/release/admin/*`): доступ (admin JWT + `X-Release-Token` или API-токен), приём томов чанками с докачкой, sha256, распаковка, применение версий индекса и HTML (дельта поверх hardlink-копии), откат, удаление, дампы БД (восстановление с подтверждением, версия схемы), «сторона» релиза, API-токены, выгрузка/восстановление подборок редакции. Запуск: `make test-one T=release`. **7 тестов**, фикстура `fixtures/catalog.sql`, временный корень (`tantivy/`, `web/build/`, `releases/`), `RELEASE_SIDE=Prod`, `restart_on_apply=false`.

⚠ нет в доке: эндпоинтов `/release/admin/*` нет ни в одной заметке Backend (ни в [[Catalog — API]], ни отдельной). Нужна заметка «Релизы».

## Покрытие по эндпоинтам/темам

### Доступ
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `access_needs_admin_and_release_token` | user + токен → 403; admin без токена → 403 `release_token`; неверный токен → 403; admin + токен → 200; без `RELEASE_TOKEN` в конфиге → 503. | ⚠ нет в доке — `GET /release/admin/status` |
| `side_is_explicit` | Без `RELEASE_SIDE` → 503 с текстом про `RELEASE_SIDE`; на стороне Local — `POST /versions/html/rollback` и `GET /tokens` → 409 `release_side`; на Prod — `POST /bundles` → 409 `release_side`. | ⚠ нет в доке |
| `api_tokens_issue_use_and_revoke` | `POST /tokens` → токен `nrt_` 68 символов (один раз); API-токен даёт `/status` без JWT; выпустить новый токен API-токеном нельзя (401); список с `last_used_at` без самого токена; `DELETE /tokens/{id}` → 204, после — 401. | ⚠ нет в доке |

### Приём пакета
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `chunks_resume_by_offset_and_bad_sha256_is_rejected` | `POST /uploads` (манифест) → принято 0 байт; чанк по смещению; повтор смещения → 409 `offset_mismatch`; повторный POST возвращает принятый размер (докачка); недокачанный том — finish/unpack 409; неверный sha256 → finish 400 и том удаляется (снова 0 байт). | ⚠ нет в доке — `/uploads`, `/uploads/{id}/volumes/{name}`, `/finish`, `/unpack` |

### Версии: применение, дельта, откат, удаление
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `apply_delta_rollback_and_delete` | После ship (чанки по трети + unpack 202 + ожидание операции): `GET /versions` (индекс и HTML, `free_bytes`); apply индекса — `catalog` становится симлинком, `collections.current` переключён; дельта HTML (изменённый/удалённый/новый файл, новый чанк): `manifest.html.mode=delta`, `base`, `files=2`, `removed`; apply → `previous`; старая версия не меняется (hardlink не переписан); удалить текущую → 409; rollback → `current`; удалить неактивную → 204; начальная `initial-*` в списке. | ⚠ нет в доке — `/versions`, `/versions/{kind}/{id}/apply`, `/versions/{kind}/rollback`, `DELETE /versions/{kind}/{id}` |

### Дампы
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| `restore_checks_confirm_word_and_schema_version` | `GET /dumps` — список; restore с неверным словом → 400; верное слово, но схема 1 ≠ текущей → 409 `schema_mismatch`; `GET /dumps/{name}/data?offset=` → 200 (докачка); `DELETE /dumps/{name}` → 204. | ⚠ нет в доке |
| `editorial_restore_replaces_only_featured_collections` | `dumps::create_editorial` + `restore_editorial` (функции, не HTTP): подборки редакции возвращаются (название, элементы), лишняя подборка редакции удаляется, пользовательская коллекция не трогается. | ⚠ нет в доке (затрагивает таблицы `collections` социального модуля — см. [[Social — API#Коллекции]]) |

## Тестовые данные

- Фикстура `fixtures/catalog.sql` (см. выше набор фильмов/книг), `Ctx::new` создаёт временный корень (`tantivy/`, `web/build/`, `releases/`) с `Drop`, `RELEASE_SIDE=Prod`, `restart_on_apply=false`; файлы пишет хелпер `write(path, content)`.
- Пакеты строит `bundle::BuildOptions` → `ship()`: заливка чанками (`chunk(offset, bytes)`), проверка `received[0].bytes`, финализация (204), применение (202) и ожидание `wait_op()` (`operation.ok = true`).
- Входные данные: смещение не с того места → 409 `offset_mismatch`; повтор завершённого → 409; неверный sha256 → 400 и сброс `bytes = 0`; HTML-дельта: изменённый + новый файл (`files = 2`), удалённый `books/be/belaya.html.br`; запрос без `X-Release-Token` → 403 `code = release_token`; без настроенного токена → 503; восстановление дампа без слова подтверждения/с чужой версией схемы → отказ; API-токены — выдача/использование/отзыв; подборки редакции — заменяются только featured.

## Что ещё покрыть

- P1 `release_upload_rejects_path_traversal_in_archive` — пакет с `../` и абсолютными путями/симлинками → 400, ничего вне корня не пишется.
- P1 `revoked_api_token_cannot_upload_or_apply` — `DELETE /tokens/{id}` → следующий вызов 401/403.
- P1 `release_token_compare_is_constant_time_and_not_logged` — токен не попадает в логи/ответы ошибок.
- P1 `dump_restore_wrong_side_refused` — `/dumps/{name}/restore` при `RELEASE_SIDE` не совпадающем с пакетом → 409.
- P1 `concurrent_apply_is_rejected` — два apply одновременно → второй 409, версия одна.
- P2 `chunk_oversize_and_negative_offset` — offset > размера, пустой чанк, превышение лимита тела → 400/413.
- P2 `rollback_without_previous_is_409` — откат первой версии.
- P2 `delete_active_version_is_refused` — удаление текущей версии → 409.
- P2 `dumps_push_pull_require_admin` — `/dumps/pull`, `/dumps/{name}/push`, `/remote/dumps`: user 403.
- P2 `disk_full_during_apply_keeps_old_version` — нехватка места (`free_bytes`) → старая версия активна.
- P3 `tokens_list_hides_secret` — `GET /tokens` без значения токена.
- Нагрузочные сценарии: загрузка пакета 2 ГБ чанками по 8 МБ (oha/скрипт, 1 поток) — память процесса < 200 МБ, скорость ≥ 30 МБ/с; apply под фоном k6 50 RPS `GET /entities/{slug}` — p95 чтения < 150 мс, 0 ошибок при свапе hardlink-копии.

## Оценка
- **Нужен ли:** все ценные — релизы и восстановление БД на проде это самое опасное место; тесты нужны обязательно. `apply_delta_rollback_and_delete` использует `sleep(1100ms)` (id по секундам) и опрос `wait_op` до 30 с — потенциально медленный/флейки под нагрузкой CI.
- **Дыры:**
  - Не проверены: `POST /bundles`, `GET/DELETE /bundles/{id}`, `POST /bundles/{id}/push`, `POST /bundles/prune`, `POST /dumps` (создание), `POST /dumps/{name}/push`, `POST /dumps/pull`, `GET /remote/dumps`, успешный restore дампа (только отказы).
  - Применение индекса: откат индекса (`/versions/index/rollback`) и удаление версии индекса.
  - Восстановление подборок через HTTP (`mode: editorial`?) — только функциями.
  - Пустой/обрезанный манифест, путь с `..` в имени тома (path traversal) — важно для безопасности.
- **Нагрузка:** не публичные ручки; имеет смысл замер приёма больших томов (чанки, память на 2 ГБ сервере), а не RPS.
