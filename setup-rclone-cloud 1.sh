#!/usr/bin/env bash
#
# Настройка автоподключения Яндекс.Диска (rclone remote "anton:")
# как пользовательского systemd-сервиса с примонтированной папкой ~/Cloud.
#
# Запуск:
#   bash setup-rclone-cloud.sh
#
set -euo pipefail

REMOTE="anton:"
MOUNT_DIR="$HOME/Cloud"
SERVICE="rclone-cloud.service"
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/$SERVICE"
RCLONE="$(command -v rclone || true)"
RCLONE_CONF="$HOME/.config/rclone/rclone.conf"

echo "==> rclone: ${RCLONE:-НЕ НАЙДЕН}"
if [ -z "$RCLONE" ]; then
    echo "Ошибка: rclone не установлен." >&2
    exit 1
fi

echo "==> Проверяю remote '${REMOTE}'..."
if ! rclone listremotes | grep -qx "$REMOTE"; then
    echo "Ошибка: remote '${REMOTE}' не найден в конфигурации rclone." >&2
    exit 1
fi

if [ ! -f "$RCLONE_CONF" ]; then
    echo "Ошибка: файл конфигурации '$RCLONE_CONF' не найден." >&2
    exit 1
fi

echo "==> Точка монтирования: $MOUNT_DIR"
mkdir -p "$MOUNT_DIR"

echo "==> Готовлю каталог пользовательских юнитов systemd: $UNIT_DIR"
mkdir -p "$UNIT_DIR"

echo "==> Пишу юнит '$UNIT_FILE'"
cat > "$UNIT_FILE" <<EOF
# Сгенерировано setup-rclone-cloud.sh — правки переживёт, но не нужно.
[Unit]
Description=rclone mount: $REMOTE → $MOUNT_DIR (Яндекс.Диск)
Documentation=man:rclone(1)
# Сетевую готовность на уровне user-сервиса systemd не отслеживает:
# network-online.target — системный. Если сеть на момент входа ещё
# не поднялась, юнит сам переживёт через Restart=on-failure ниже.

[Service]
# rclone посылает sd_notify READY после успешного монтирования,
# поэтому "активен" юнит только когда папка реально готова.
Type=notify
TimeoutStartSec=120
ExecStart=$RCLONE mount $REMOTE $MOUNT_DIR \\
    --config=$RCLONE_CONF \\
    --vfs-cache-mode full \\
    --vfs-cache-max-size 10G \\
    --vfs-cache-max-age 24h \\
    --vfs-read-ahead 128M \\
    --dir-cache-time 72h
# Корректное размонтирование при остановке/перезапуске.
# '-': не падаем, если точка уже не смонтирована.
ExecStop=-/usr/bin/fusermount3 -u $MOUNT_DIR
# Если rclone упал — перезапускаем, пока не поднимется.
Restart=on-failure
RestartSec=10
# Не сдаёмся после N попыток (например, сеть ещё не готова при входе).
StartLimitIntervalSec=0
# Гасить только основной процесс; дети FUSE не остаются висеть.
KillMode=process
# Даём rclone время аккуратно сбросить кэш на диск.
TimeoutStopSec=30

[Install]
# Старт при входе в сеанс пользователя, независимо от композитора.
WantedBy=default.target
EOF

echo "==> systemctl --user daemon-reload"
systemctl --user daemon-reload

echo "==> Включаю автозапуск и запускаю '$SERVICE'"
systemctl --user enable "$SERVICE"
systemctl --user start "$SERVICE"

echo
echo "==> Статус:"
systemctl --user --no-pager status "$SERVICE" | head -12

if mountpoint -q "$MOUNT_DIR"; then
    echo
    echo "OK: '$MOUNT_DIR' примонтирован."
    df -h "$MOUNT_DIR" | tail -1
else
    echo
    echo "ВНИМАНИЕ: точка ещё не смонтирована. Проверьте:"
    echo "  systemctl --user status $SERVICE"
    echo "  journalctl --user -u $SERVICE -f"
    exit 1
fi
