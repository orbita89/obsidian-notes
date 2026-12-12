---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/admin_scripts.rs
---
# Тесты — admin_scripts
Админка Python-скриптов каталога (`catalog::scripts`). Запуск: `make test-one T=admin_scripts`. **1 тест** (сценарный). `dev_login=true`, `scripts_python=None` — скрипты реально не запускаются.

## Покрытие по эндпоинтам/темам
### /admin/scripts
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| admin_sees_registry_and_flags_are_checked | user → 403; admin видит реестр, в `books-llm` есть флаг `limit` (int, описание); значение с shell-инъекцией → 400; неизвестный флаг → 400; без SCRIPTS_PYTHON → 503; неизвестный скрипт → 404; jobs 200; jobs/999999 и cancel → 404; report неизвестного → 404 | [[Catalog — API#ИИ и скрипты\|GET /admin/scripts, POST run, jobs, cancel, report]] |

## Тестовые данные
- **Фикстуры**: нет; токены через `POST /api/v1/auth/dev/login {login, role}` (хелпер `token(state, login, role)`) — admin и user.
- Реестр скриптов: проверяется наличие `books-llm` и описание флагов.
- Входные данные: `{"flags":{"ai":"x; rm -rf /"}}` → 400 (инъекция в значение), `{"flags":{"evil":true}}` → 400 (неизвестный флаг), `{"flags":{"limit":10}}` → принят/валиден, `POST /scripts/nope/run {}` → 404; `GET /scripts/jobs` → список; `GET /jobs/999999`, `POST /jobs/999999/cancel`, `GET /scripts/nope/report` → 404; user на `GET /admin/scripts` → 403.

## Что ещё покрыть
- **P1** `scripts_require_auth_401` — все `/admin/scripts*` без токена → 401, author → 403.
- **P1** `run_rejects_second_concurrent_job_of_same_script` — `POST /admin/scripts/{id}/run` дважды параллельно → второй 409 (на 2 ядрах два тяжёлых скрипта = отказ сервиса).
- **P1** `flag_values_validated_by_type_and_range` — `limit: -1 | "10" | 10^12`, строковые флаги с `\n`, `$()`, обратными кавычками → 400.
- **P1** `cancel_stops_process_and_marks_job` — `POST /jobs/{job}/cancel` на живой (фейковый sleep-скрипт) job → статус cancelled, процесс убит.
- **P2** `progress_endpoint_streams_and_404_for_unknown` — `GET /admin/scripts/{id}/progress`.
- **P2** `report_returns_last_run_output` — `GET /admin/scripts/{id}/report` после завершения содержит отчёт.
- **P2** `jobs_list_paginated_and_ordered` — `/admin/scripts/jobs` новые сверху, лимит.
- **P2** `cancel_finished_job_is_conflict` — отмена завершённого → 409.
- **P3** `registry_flags_have_descriptions` — у каждого флага описание и тип.
- **Нагрузочные сценарии**: не HTTP-нагрузка; сценарий — запуск одного скрипта и параллельно k6 20 VU на публичный каталог: p95 публичных GET не хуже ×2 от базы, память < 1,5 ГБ.

## Оценка
- **Нужен ли**: да — проверка флагов защищает от инъекции в командную строку. Но один «мега-тест»: при падении непонятно, что сломалось; стоит разбить на 3–4.
- **Дыры**: `GET /admin/scripts/{id}/progress` не тестирован; 409 «задача уже идёт» и 202 успешного запуска не проверены (нужен фейковый python, напр. `/bin/true`); `jobs/{job}?after=N` (лог) не проверен; 401 без токена; author → 403.
- **Нагрузка**: не нужна (админка).
