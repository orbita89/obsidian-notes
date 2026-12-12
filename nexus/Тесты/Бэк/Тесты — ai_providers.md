---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/ai_providers.rs
---
# Тесты — ai_providers
Провайдеры ИИ админки (`catalog::ai`): ключи шифруются в БД (pgcrypto), наружу не отдаются. Запуск: `make test-one T=ai_providers`. **2 теста**. `dev_login`, `ai_secret_key=test-secret`.

## Покрытие по эндпоинтам/темам
### /admin/ai/providers
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| admin_manages_ai_providers_with_encrypted_keys | user → 403; пустые ключи → 400; создание 201: первый — default, base_url без /, `keys_count`, `keys_hint`, ключа нет в ответе; дубль slug → 409; в БД зашифровано, `pgp_sym_decrypt` даёт ключи; второй с `is_default` снимает флаг с первого; PATCH workers/base_url="" → null, ключи не тронуты; `per_request=0` → 400; test неизвестного → 404; DELETE 204, повтор 404 | [[Catalog — API#ИИ и скрипты\|GET/POST/PATCH/DELETE /admin/ai/providers]] |
| without_secret_providers_cannot_be_created | без `AI_SECRET_KEY` POST → 503 | [[Catalog — API#ИИ и скрипты\|POST /admin/ai/providers]] |

## Тестовые данные
- **Фикстуры**: нет; токены `dev/login` (admin, user). Требуется секрет шифрования ключей (тест `without_secret_providers_cannot_be_created` — без него создание отвергается).
- Payload'ы: `{slug:"deepseek", kind:"openai", model, api_keys:[...2]}`; `{slug:"x", kind:"openai", model:"m", api_keys:[]}` → 400 (пустые ключи); `{slug:"claude", kind:"anthropic", model:"claude-haiku-5-5", api_keys:["sk-ant-key-000003"], is_default:true}` → 201, список `[("claude",true),("deepseek",false)]` (default единственный).
- PATCH `{workers:4, base_url:""}` → 200, `base_url` null, `keys_count` = 2 (ключи не тронуты); `{per_request:0}` → 400; `POST /nope/test` → 404. Ключи в ответе не раскрываются (только счётчик/маска).

## Что ещё покрыть
- **P1** `api_keys_never_returned_in_any_response` — GET/POST/PATCH/list: нет полного ключа, в БД ключ зашифрован (не равен исходнику).
- **P1** `providers_admin_only` — `/admin/ai/providers*` user/author → 403, без токена 401.
- **P1** `test_endpoint_does_not_leak_key_in_error` — `POST /admin/ai/providers/{slug}/test` с мок-провайдером 401 → сообщение без ключа.
- **P1** `base_url_rejects_internal_addresses` — SSRF: `http://169.254.169.254`, `localhost` (вне dev) → 400.
- **P2** `slug_duplicate_conflict_and_validation` — повтор slug → 409; slug с юникодом/пробелом/пустой → 400.
- **P2** `delete_provider_and_default_fallback` — `DELETE /admin/ai/providers/{slug}`: 404 неизвестный; удаление default — другой не становится default молча (или становится — зафиксировать).
- **P2** `parallel_set_default_keeps_single_default` — два PATCH `is_default:true` параллельно → ровно один default (частичный уникальный индекс).
- **P2** `workers_per_request_range_edges` — min/max границы принимаются, ±1 → 400.
- **P3** `list_sorted_default_first` — порядок списка.
- **Нагрузочные сценарии**: не нужны (админка, единицы запросов); только `.../test` — 5 параллельных проверок не блокируют рантайм (p95 прочих GET < 100 мс).

## Оценка
- **Нужен ли**: да, особенно проверка шифрования. Первый тест — длинный сценарий, стоит разбить.
- **Дыры**: успешный `POST /{slug}/test` (нужен fake model как в ai_tutor); PATCH с новыми ключами (замена/шифрование); PATCH неизвестного → 404; удаление default — кто станет default?; 401 без токена.
- **Нагрузка**: не нужна.
