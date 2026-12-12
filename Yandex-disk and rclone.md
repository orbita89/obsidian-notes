ЗАДАЧА
Установи на Ubuntu 24.04 иногда может быть не Ubuntu два клиента Яндекс.Диска:
1. rclone → папка ~/Cloud (монтирование)
2. yandex-disk → папка ~/YandexDisk (синхронизация)
ЧАСТЬ 1 — rclone (нужен sudo)
sudo apt install -y rclone
rclone config                    # remote с именем РОВНО "anton", тип "yandex"
bash ~/setup-rclone-cloud.sh     # автозапуск монтирования
Проверка: systemctl --user is-active rclone-cloud.service → active
ЧАСТЬ 2 — yandex-disk (БЕЗ sudo)
bash ~/.local/bin/install-yandex-disk.sh   # скачает deb, распакует в ~/.local
~/.local/bin/yandex-disk-setup.sh          # авторизация: ссылка + код
Проверка: yandex-disk status → Synchronization core status: idle
КРИТИЧНЫЕ ЛОВУШКИ
#	Проблема
1	segfault в libproxy
2	yandex-disk не принимает токен rclone
3	REST API душит скорость
4	Лимит 1 ГБ на файл
5	Device or resource busy
6	rclone завис на выгрузке
ОГРАНИЧЕНИЯ АККАУНТА
Total space:   10 GB
Max file size: 1 GB    ← жёсткий лимит бесплатного тарифа
ИСПОЛЬЗОВАНИЕ
cp файл.tar.gz ~/YandexDisk/Uploads/    # быстрая загрузка (рекомендуется)
cp файл.tar.gz ~/Cloud/Uploads/         # экономит место на SSD
yandex-disk status                      # прогресс
rclone ls anton:Uploads/                # содержимое облака
📁 Все полезные файлы
Файл
~/CLOUD-SETUP-PROMPT.md
~/YANDEX-DISK-README.md
~/setup-rclone-cloud.sh
~/.local/bin/install-yandex-disk.sh
~/.local/bin/yandex-disk-setup.sh
💡 Ваша памятка на одну строку:
Хочу большую загрузку → cp файл ~/YandexDisk/Uploads/
Хочу переустановить всё → bash ~/.local/bin/install-yandex-disk.sh + bash ~/setup-rclone-cloud.sh