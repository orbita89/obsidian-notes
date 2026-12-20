---
tags: [neovim, install]
---
# Установка Neovim и LazyVim

← [[00 Neovim — оглавление]]

## Почему не `apt install neovim`
В Ubuntu 24.04 в репозитории лежит Neovim **0.9**, а LazyVim требует **≥ 0.11**. Поэтому ставим официальный релиз с GitHub в `~/.local` (без sudo).

## Быстрая установка (скрипт)
```bash
bash ~/Documents/Obsidian\ Vault/Neovim/install-neovim.sh
source ~/.zshrc
```
Дополнительные утилиты (поиск по файлам, буфер обмена):
```bash
sudo apt install -y ripgrep fd-find xclip build-essential nodejs npm
```
- `ripgrep` — поиск текста по проекту (`Space /`)
- `fd-find` — быстрый поиск файлов
- `xclip` — общий с системой буфер обмена (`y` в nvim → `Ctrl+V` в браузере)
- `gcc` — компиляция парсеров Tree-sitter
- `nodejs/npm` — многие LSP-серверы (TS, JSON, YAML…)
- Опционально: [lazygit](https://github.com/jesseduffield/lazygit) — git-интерфейс (`Space g g`)
- Опционально: **Nerd Font** (например JetBrainsMono Nerd Font) — иначе вместо иконок будут квадратики. Установить шрифт и выбрать его в терминале.

## Ручная установка по шагам
```bash
# 1. Neovim
cd ~/.local
curl -LO https://github.com/neovim/neovim/releases/latest/download/nvim-linux-x86_64.tar.gz
tar xzf nvim-linux-x86_64.tar.gz && rm nvim-linux-x86_64.tar.gz
mkdir -p ~/.local/bin && ln -sf ~/.local/nvim-linux-x86_64/bin/nvim ~/.local/bin/nvim
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
nvim --version          # проверить версию

# 2. Бэкап старой конфигурации (если была)
mv ~/.config/nvim ~/.config/nvim.bak
mv ~/.local/share/nvim ~/.local/share/nvim.bak   # плагины
mv ~/.local/state/nvim ~/.local/state/nvim.bak
mv ~/.cache/nvim ~/.cache/nvim.bak

# 3. LazyVim starter
git clone https://github.com/LazyVim/starter ~/.config/nvim
rm -rf ~/.config/nvim/.git     # отвязать от репозитория шаблона

# 4. Первый запуск — плагины поставятся сами
nvim
```
macOS: `brew install neovim`.

## Проверка
- `nvim` → стартовый экран LazyVim (dashboard).
- `:checkhealth` — диагностика (что не установлено/не работает).
- `:LazyHealth` — проверка именно LazyVim.
- Выход без сохранения: `:q!`, выйти из всего: `:qa`.

## Где что лежит
| Путь | Что |
|---|---|
| `~/.config/nvim/` | ваша конфигурация |
| `~/.config/nvim/lua/config/options.lua` | настройки (номера строк, отступы…) |
| `~/.config/nvim/lua/config/keymaps.lua` | свои горячие клавиши |
| `~/.config/nvim/lua/config/autocmds.lua` | автокоманды |
| `~/.config/nvim/lua/plugins/*.lua` | свои плагины / переопределения |
| `~/.config/nvim/lazyvim.json` | включённые Extras |
| `~/.config/nvim/lazy-lock.json` | версии плагинов (лок-файл) |
| `~/.local/share/nvim/` | установленные плагины, Mason-пакеты |

> Совет: положите `~/.config/nvim` в свой git-репозиторий — конфиг переедет на новый ноутбук одной командой.

## Обновление
- Neovim: повторить шаг 1 (скачать свежий tar.gz).
- Плагины: `Space l` → `U` (Update) или `:Lazy update`.
- LSP/форматтеры: `:Mason` → `U`.

## Полное удаление
```bash
rm -rf ~/.config/nvim ~/.local/share/nvim ~/.local/state/nvim ~/.cache/nvim
rm -rf ~/.local/nvim-linux-x86_64 ~/.local/bin/nvim
```
