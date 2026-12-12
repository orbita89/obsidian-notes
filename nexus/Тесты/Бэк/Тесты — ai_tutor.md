---
tags: [nexus, tests, backend]
updated: 2026-12-11
suite: app/tests/ai_tutor.rs
---
# Тесты — ai_tutor
ИИ-преподаватель (`catalog::tutor`): свои ключи пользователя, обсуждения (книги, произведения, люди, теги, студии), ответ потоком SSE; промпты админки. Запуск: `make test-one T=ai_tutor`. **4 теста**. Фикстура `catalog`; `fake_model()` — локальная OpenAI-совместимая модель (проверяет stream=true и system-сообщение, отдаёт 2 дельты + usage).

## Покрытие по эндпоинтам/темам
### Обсуждения и свои ключи
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| tutor_answers_with_users_own_key | /books/фильм → 404; создание 201; без ключа сообщение → 409 `no_ai_provider`; свой ключ 201 (default, `key_hint`, ключа нет в ответе и в БД открытым); не-https base_url → 400; чужие провайдеры не видны; ответ SSE (`event: delta`/`done`), сохранён ответ, title по первому вопросу, tokens_in=150; чужое обсуждение → 404; /me/tutor total=1; DELETE 204 | [[Catalog — API#ИИ-обсуждения («тьютор»)\|/books/{slug}/tutor, /tutor/{id}, /tutor/{id}/messages, /me/ai-providers, /me/tutor]] |
| tutor_discusses_people | неизвестный человек 404; создание, список только свои (bob — 0); ответ потоком; деталь — `person`, `entity`=null; в профиле person | [[Catalog — API#ИИ-обсуждения («тьютор»)\|/people/{slug}/tutor]] |
| tutor_discusses_works_tags_and_studios | для /entities, /tags, /studios: несуществующий → 404, создание 201, список 1; /books для фильма — 404; /me/tutor total=3 с нужным полем; деталь тега — остальные цели null | [[Catalog — API#ИИ-обсуждения («тьютор»)\|/entities, /tags, /studios/{slug}/tutor]] |

### Промпты админки
| Тест | Что проверяет | Эндпоинт |
|---|---|---|
| admin_overrides_prompts_per_kind | user → 403; список: scopes, `tutor.system` builtin с `{about}`; опечатка в плейсхолдере и неизвестная scope → 400; PUT для book 200; preview book — свой текст, movie — встроенный «Ты — киновед»; DELETE 204, повтор 404 | [[Catalog — API#ИИ и скрипты\|/admin/ai/prompts, PUT/DELETE {key}/{scope}, preview]] (⚠ в доке preview — POST, в коде GET) |

## Тестовые данные
- **Фикстуры**: нет SQL; сущности/люди/теги/студии вставляются в тесте. Токены `dev/login` (user `alice`, admin `admin@example.com`).
- **Мок модели** `fake_model()` — axum на `127.0.0.1:0`, `POST /chat/completions`: ассертит `stream:true` и первую роль `system`, отвечает SSE `"Мастер — "`, `"это автор."`, usage `{prompt_tokens:150, completion_tokens:12}`, `[DONE]`.
- Payload'ы: создание обсуждения `{}` / `{title:"Вильнёв"}`; вопрос `{text:"Кто такой Мастер?", fraction:0.3}` (позиция чтения книги); свой провайдер `{kind:"openai", title:"Свой", base_url:<mock>, model, api_key}`; `base_url:"http://evil.example"` → 400 (whitelist/SSRF).
- Промпты: шаблон `"Книга {abuot}"` (опечатка плейсхолдера) → 400, `"x"` → 400 (нет обязательного), `"Ты филолог. Книга {about}."` → 200; `scopes` содержит `book`.
- tutor для works/tags/studios: на несуществующий slug → 404, существующий → 201.

## Что ещё покрыть
- **P1** `tutor_thread_of_another_user_is_404` — `GET /tutor/{id}`, `POST /tutor/{id}/messages` чужого → 404/403.
- **P1** `own_ai_provider_of_another_user_inaccessible` — `/me/ai-providers/{id}` (PATCH/DELETE/test) чужой → 404; ключ не возвращается.
- **P1** `book_tutor_respects_reader_access` — `/books/{slug}/tutor` для книги без `public_read` у не-vip → 403 (не утечь текст через контекст).
- **P1** `message_text_limits` — `text` пустой, только пробелы, > лимита → 400; `fraction` < 0, > 1, NaN → 400.
- **P1** `model_error_midstream_saves_partial_or_nothing` — мок рвёт SSE → корректная ошибка, нет «висящего» сообщения в БД.
- **P2** `usage_tokens_recorded` — prompt/completion токены (150/12) сохранены в БД/ответе.
- **P2** `prompt_preview_renders_placeholders` — `POST /admin/ai/prompts/preview`; `PUT/DELETE /admin/ai/prompts/{key}/{scope}` неизвестный scope → 404, сброс к дефолту.
- **P2** `me_tutor_list_paginated` — `GET /me/tutor` limit 0/101, порядок.
- **P2** `unicode_and_emoji_in_question_roundtrip` — вопрос с эмодзи/RTL сохраняется без порчи.
- **P2** `tutor_without_any_provider_returns_clear_error` — нет своего ключа и default → 4xx с кодом.
- **P3** `delete_thread_cascades_messages` — если есть удаление.
- **Нагрузочные сценарии**: `POST /tutor/{id}/messages` со стримом от мока с задержкой 5 с — k6 30 VU: открытые стримы не блокируют прочие запросы (p95 `GET /me` < 50 мс), память на соединение < 1 МБ; лимит параллельных стримов на пользователя.

## Оценка
- **Нужен ли**: ценная — проверяет изоляцию чужих данных и шифрование ключей. `tutor_discusses_people` и `works_tags_and_studios` частично повторяют один сценарий; можно параметризовать.
- **Дыры**: `PATCH/DELETE /me/ai-providers/{id}` и `POST /me/ai-providers/{id}/test` не тестированы; доступ к чужому `/me/ai-providers/{id}` (404/403); DELETE чужого обсуждения; ошибка модели/обрыв потока (что сохраняется); 401 без токена; лимиты длины `text`/`fraction`.
- **Нагрузка**: `POST /tutor/{id}/messages` — долгий SSE-поток, держит соединения и память на слабом сервере: кандидат на тест параллельных потоков (с фейковой моделью).
