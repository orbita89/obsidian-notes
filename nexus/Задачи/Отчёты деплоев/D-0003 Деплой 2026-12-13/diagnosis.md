На сервере 155.212.187.93 не установлен pnpm — скрипт деплоя упал на проверке его наличия. Человеку нужно:

1. Подключиться к серверу и проверить: `node -v`, `npm -v`, `pnpm -v`.
2. Установить pnpm: `npm install -g pnpm` или через corepack: `corepack enable && corepack prepare pnpm@latest --activate`.
3. Убедиться, что pnpm появился в PATH: `command -v pnpm` (выйти/зайти заново по SSH).
4. Проверить, что deploy.sh ищет pnpm именно так: `command -v pnpm` — если путь не найден, поправить окружение.
5. Повторить деплой D-0003 после установки.

VERDICT: DIAGNOSED
