---
tags: [neovim, lazyvim, plugins]
---
# LazyVim — плагины, Extras, LSP

← [[00 Neovim — оглавление]]

## Что входит «из коробки»
| Плагин                               | Назначение                                                |
| ------------------------------------ | --------------------------------------------------------- |
| lazy.nvim                            | менеджер плагинов                                         |
| snacks.nvim                          | picker (поиск), dashboard, терминал, уведомления, lazygit |
| neo-tree / snacks explorer           | файловое дерево                                           |
| nvim-treesitter                      | подсветка синтаксиса, текстовые объекты                   |
| nvim-lspconfig + mason               | языковые серверы (автодополнение, переход к определению)  |
| blink.cmp                            | автодополнение                                            |
| conform.nvim                         | форматирование                                            |
| nvim-lint                            | линтеры                                                   |
| gitsigns                             | git-метки на полях                                        |
| which-key                            | подсказки по клавишам                                     |
| flash.nvim                           | быстрые прыжки                                            |
| mini.ai / mini.surround / mini.pairs | текстовые объекты, обрамления, автоскобки                 |
| trouble.nvim                         | список ошибок                                             |
| todo-comments                        | подсветка TODO/FIXME                                      |
| tokyonight                           | цветовая тема                                             |
| bufferline, lualine                  | вкладки буферов и статус-строка                           |

## Lazy — менеджер плагинов (`Space l` или `:Lazy`)
| Клавиша | Действие |
|---|---|
| `I` | установить недостающие |
| `U` | обновить все |
| `S` | sync (установить + обновить + удалить лишние) |
| `X` | очистить неиспользуемые |
| `C` | проверить обновления |
| `L` | лог изменений |
| `R` | восстановить версии из `lazy-lock.json` |
| `P` | профилирование запуска |
| `?` | справка |
| `q` | закрыть |

## LazyExtras (`x` на dashboard или `:LazyExtras`)
Готовые модули для языков и инструментов. Курсор на строку → `x` включить/выключить → перезапустить nvim.

Рекомендуемые для вас (PHP/веб/бэкенд):
- `lang.php` — PHP (intelephense/phpactor), форматирование
- `lang.typescript`, `lang.json`, `lang.yaml`, `lang.markdown`, `lang.sql`, `lang.docker`
- `lang.python`, `lang.go`, `lang.rust` — по необходимости
- `dap.core` — отладчик (`Space d …`), для PHP — xdebug
- `test.core` — запуск тестов (`Space t …`)
- `editor.harpoon2` — быстрое переключение между избранными файлами
- `ai.copilot` / `ai.codeium` / `ai.claudecode` — AI-ассистенты
- `coding.yanky` — история копирований
- `editor.mini-files` — альтернативный файловый менеджер
- `util.dot`, `util.mini-hipatterns`

Включённые Extras сохраняются в `~/.config/nvim/lazyvim.json`.

## Mason — установка LSP, форматтеров, линтеров (`:Mason` / `Space c m`)
| Клавиша | Действие |
|---|---|
| `i` | установить пакет под курсором |
| `X` | удалить |
| `u` / `U` | обновить один / все |
| `/` | фильтр |
| `g?` | справка |

Обычно ставить руками не нужно — Extras ставят нужные пакеты сами.

## Свой плагин
Создайте файл `~/.config/nvim/lua/plugins/имя.lua`:
```lua
return {
  -- добавить плагин
  { "folke/zen-mode.nvim", cmd = "ZenMode", keys = { { "<leader>z", "<cmd>ZenMode<cr>", desc = "Zen" } } },

  -- сменить тему
  { "catppuccin/nvim", name = "catppuccin" },
  { "LazyVim/LazyVim", opts = { colorscheme = "catppuccin" } },

  -- отключить встроенный плагин
  { "akinsho/bufferline.nvim", enabled = false },

  -- поменять настройки встроенного
  { "nvim-neo-tree/neo-tree.nvim", opts = { filesystem = { filtered_items = { visible = true } } } },
}
```
Ключи спецификации: `opts` — настройки, `keys`/`cmd`/`ft`/`event` — ленивые триггеры загрузки, `dependencies`, `config = function() … end`, `enabled`.

## Настройки редактора
`~/.config/nvim/lua/config/options.lua`:
```lua
local opt = vim.opt
opt.relativenumber = true   -- относительные номера (по умолчанию включено)
opt.tabstop = 4
opt.shiftwidth = 4
opt.wrap = false
opt.scrolloff = 8
vim.g.autoformat = false    -- отключить автоформат при сохранении
```
