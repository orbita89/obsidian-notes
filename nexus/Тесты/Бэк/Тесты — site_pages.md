---
tags: [nexus, tests, backend]
updated: 2026-12-14
suite: app/tests/site_pages.rs
---
# Тесты — site_pages

Страницы сайта из админки (`catalog::site_pages`, `admin::site_pages`). Задача [[T-0016 Что нового и автообновление приложения]].
Запуск: `make test-one T=site_pages`. **3 теста.** Без фикстур (засев — миграции); токен админа через `dev/login`.

| Тест | Что проверяет |
|---|---|
| `whats_new_is_seeded_and_public` | миграция засеяла `whats-new` («Что нового»), `GET /catalog/pages/whats-new` → 200, в теле первый выпуск `sp-release` |
| `built_in_pages_cannot_be_deleted` | `DELETE /catalog/admin/pages/{about,apps,whats-new}` → 400 |
| `whats_new_release_is_prepended_by_patch` | новый выпуск наверх через `PATCH body_html` (как «Добавить выпуск» в админке), старый остаётся |
