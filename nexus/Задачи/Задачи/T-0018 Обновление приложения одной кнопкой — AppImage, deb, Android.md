---
id: T-0018
project: nexus
type: task
status: review
executor: ai+human
priority: P2
area: app
repos:
  - nexus_web
branch: T-0018-update-everywhere
created: 2026-12-15
updated: 2026-12-15
done:
deploy:
auto_deploy: true
source:
parent: "[[T-0016 Что нового и автообновление приложения]]"
tags:
  - nexus
  - задача
---
# T-0018 Обновление приложения одной кнопкой — AppImage, deb, Android

## Цель
Вышла новая версия → в приложении плашка «Доступна версия X — Обновить» → нажал → приложение полностью обновилось. Неважно, как установлено: AppImage, `.deb` или Android APK.

## Готово, когда
- [x] 🤖 `.deb`: скачать, проверить подпись, `pkexec apt-get install`, перезапуск (`nexus_app/src-tauri/src/update.rs`).
- [x] 🤖 Android: APK в кэш, проверка подписи, системный установщик; первый раз — настройки «Установка неизвестных приложений» (`UpdatePlugin.kt`, `REQUEST_INSTALL_PACKAGES`).
- [x] 🤖 AppImage — как было (tauri-plugin-updater), плюс проценты скачивания.
- [x] 🤖 `scripts/release.sh` подписывает `.deb`/`.apk` ключом `updater.key`, пишет `downloads/update.json` (только файлы этой версии).
- [x] 🤖 Плашка: проценты, понятные сообщения (отменили пароль, нужно разрешение Android), «Скачать» для неизвестной установки.
- [ ] 🧑 Выпуск 0.3.0: поднять `version`, `scripts/release.sh`, `scripts/publish.sh`; один раз поставить 0.3.0 вручную на .deb и Android (0.2.0 так обновляться не умеет).
- [ ] 🧑 Проверить на устройствах обновление 0.3.0 → 0.3.1: AppImage, .deb, Android.

## Контекст
- Ветки: `nexus_web` — `T-0018-update-everywhere` (плашка, `native.ts`, тест `native-update.spec.ts`, `docs/tauri.md`); `nexus_app` — `T-0018-update-everywhere` (Rust, Kotlin, release.sh). Приложение выпускается не `deploy.sh`, а `release.sh` + `publish.sh`.
- Заодно починена сборка под Android: `unminimize`/`set_fullscreen` (T-0015) есть только на десктопе.
- Проверено: `cargo check` (Linux и `aarch64-linux-android`), тесты `update.rs` (3), `svelte-check`, eslint. Реальное обновление на устройстве — не проверено (нужен выпуск).

## Журнал
- 2026-12-15 — сделано ИИ, ждёт выпуска и проверки на устройствах.
- 2026-12-15 — влито в main: nexus_web 88debd6 (запушено), nexus_app 8f9567c (у nexus_app нет remote — только локально). Ждёт выпуска 0.3.0 и 0.3.1.
