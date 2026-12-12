[ Клиент (Браузер) ] │ ▼ 1. Браузерный кэш (RAM / локальный диск пользователя) └── Есть файл? ──► [ДА] ──► Мгновенная отрисовка (0 мс, 0 байт сети) │ [НЕТ] ▼ 2. CDN / Edge-кэш (Российский CDN или быстрый NVMe VPS) — Те самые 10–15% └── Есть в кэше? ──► [ДА] (HTTP 200 HIT) ──► Возврат файла (5–20 мс) │ [НЕТ] (HTTP 200 MISS) ▼ 3. Origin-хранилище (HDD / S3 / Storage Box) — Полный архив (100% данных) └── Чтение с HDD ──► Отдача в CDN + Сохранение в кэш ──► Возврат (80–200 мс)



Вот готовый, исчерпывающий системный промпт (техническое задание и конфигурация), который можно сохранить себе или скормить любой AI-модели/DevOps-инженеру для развертывания проекта под ключ.

Markdown

````
# ТЕХНИЧЕСКОЕ ЗАДАНИЕ И АРХИТЕКТУРА СЕРВЕРА (МЕДИА-САЙТ: КАРТИНКИ + ТРЕЙЛЕРЫ)

## 1. ЦЕЛЬ ПРОЕКТА
Развернуть отказоустойчивую, быструю и экономичную веб-систему для раздачи тяжелой медиатеки (1 ТБ+ картинок, постеров, фрагментов и видео-трейлеров) с аудиторией в РФ, потратив минимальный бюджет без использования заблокированных или нестабильных CDN (Cloudflare).

---

## 2. АППАРАТНАЯ СТРУКТУРА (ГИБРИДНАЯ СХЕМА)
Аренда 1 физического сервера или Storage VPS со следующими накопителями:

*   **Диск 1: Системный NVMe SSD (40–80 ГБ)**
    *   Назначение: ОС (Ubuntu 22.04/24.04), база данных (MySQL/PostgreSQL), PHP-FPM, системный кэш Nginx (`proxy_cache`).
    *   Причина: Обеспечивает отклик динамики (API/HTML) за 5–15 мс и сверхбыструю отдачу 90% популярных картинок.
*   **Диск 2: Дополнительный арендованный HDD (1 ТБ+)**
    *   Назначение: Долгосрочный архив всех медиафайлов (оригиналы картинок, постеры, фрагменты, видеофайлы).
    *   Причина: Максимально дешевое хранение терабайтов информации.

---

## 3. ПОТОК ДАННЫХ И ПРИНЦИП РАБОТЫ (ЗАКОН ПАРЕТО 80/20)

1.  **Динамические запросы (API / Страницы):**
    `Браузер` ──► `Nginx` ──► `PHP-FPM` ──► `БД на SSD`
    *Время отклика:* 5–20 мс. HDD вообще не задействуется.

2.  **Раздача изображений и фрагментов:**
    `Браузер` ──► `Nginx (Публичный порт 443, HTTP/2)`
    *   **Проверка 1 (Браузерный кэш):** Если файл уже открывался, отдача из локальной памяти браузера (0 мс).
    *   **Проверка 2 (Nginx proxy_cache на NVMe SSD):** Если файл есть в кэше (HIT), он отдается напрямую с NVMe SSD (1–3 мс). Механический HDD не нагружается.
    *   **Проверка 3 (Чтение с HDD при MISS):** Если файл запрошен впервые, Nginx считывает его с HDD (`/mnt/storage/media/images/`), отдает пользователю и параллельно сохраняет копию в папку кэша на SSD. Все последующие запросы идут по сценарию HIT.

3.  **Раздача видео (Трейлеры):**
    `Браузер` ──► `Nginx` ──► Прямое последовательное чтение с HDD (`sendfile`).
    *   Применяется ограничение полосы (`limit_rate`), чтобы видео не забивало диск и канал. Кэширование видео на SSD отключается во избежание вытеснения картинок.

---

## 4. СТРУКТУРА ФАЙЛОВОЙ СИСТЕМЫ

### Монтирование HDD в `/etc/fstab`:
Диск монтируется с отключением лишней записи времени доступа (экономия ресурса и IOPS):
```text
UUID=<UUID_АРЕНДОВАННОГО_HDD> /mnt/storage ext4 defaults,noatime,nodiratime,nofail 0 2
````

### Организация каталогов:

Plaintext

```
/mnt/storage/
└── media/
    ├── images/
    │   ├── a1/b2/poster_1.webp        <-- Хэшированная структура каталогов
    │   └── c3/d4/poster_2_part1.webp
    └── videos/
        ├── movie_101_trailer.mp4     <-- Трейлеры в MP4/HLS
        └── movie_102_trailer.mp4

/var/cache/nginx_media/                <-- Кэш на быстром системном NVMe SSD (30-40 ГБ)
```

## 5. ЭТАЛОННАЯ КОНФИГУРАЦИЯ NGINX

Nginx

```
# Зона кэширования картинок на NVMe SSD (до 35 ГБ, хранение 30 дней)
proxy_cache_path /var/cache/nginx_media 
                 levels=1:2 
                 keys_zone=SSD_CACHE:60m 
                 max_size=35g 
                 inactive=30d 
                 use_temp_path=off;

# Внешний сервер (HTTPS / HTTP/2)
server {
    listen 443 ssl http2;
    server_name example.com;

    ssl_certificate /etc/letsencrypt/live/[example.com/fullchain.pem](https://example.com/fullchain.pem);
    ssl_certificate_key /etc/letsencrypt/live/[example.com/privkey.pem](https://example.com/privkey.pem);

    root /var/www/html;
    index index.php index.html;

    # 1. API и динамика (только SSD)
    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;
    }

    # 2. Картинки: прозрачный кэш на SSD перед HDD
    location /media/images/ {
        proxy_pass [http://127.0.0.1:8088](http://127.0.0.1:8088);
        
        proxy_cache SSD_CACHE;
        proxy_cache_valid 200 30d;
        proxy_cache_valid 404 1m;

        # Защита от шквала запросов (Thundering Herd)
        proxy_cache_lock on;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503;

        # Браузерное кэширование
        expires 30d;
        add_header Cache-Control "public, no-transform, immutable";
        add_header X-Cache-Status $upstream_cache_status;
    }

    # 3. Трейлеры: прямая раздача с HDD с нарезкой полосы
    location /media/videos/ {
        alias /mnt/storage/media/videos/;
        
        sendfile on;
        sendfile_max_chunk 1m;
        tcp_nopush on;

        # Первые 3 МБ отдаем на полной скорости для буферизации плеера, далее 1.5 МБ/с
        limit_rate_after 3m;
        limit_rate 1500k;

        expires 7d;
        add_header Cache-Control "public";
    }
}

# Внутренний виртуальный сервер для считывания картинок с HDD
server {
    listen 127.0.0.1:8088;

    location /media/images/ {
        alias /mnt/storage/media/images/;
        
        sendfile on;
        tcp_nopush on;
        tcp_nodelay on;

        # Кэш дескрипторов файлов в RAM
        open_file_cache max=100000 inactive=120s;
        open_file_cache_valid 180s;
        open_file_cache_min_uses 1;
        open_file_cache_errors on;
    }
}
```

## 6. ЧЕК-ЛИСТ ДЛЯ РАЗВЕРТЫВАНИЯ

- [ ] Определить имя второго диска командой `lsblk`.
    
- [ ] Создать файловую систему с резервом 1% под root: `mkfs.ext4 -m 1 /dev/vdb`.
    
- [ ] Зафиксировать точку монтирования в `/etc/fstab` по `UUID` с опцией `noatime,nofail`.
    
- [ ] Передать права на директории: `chown -R www-data:www-data /mnt/storage/media /var/cache/nginx_media`.
    
- [ ] Загрузить конфигурацию Nginx и проверить синтаксис: `nginx -t`.
    
- [ ] Убедиться, что в браузере при запросе картинок возвращается заголовок `X-Cache-Status: HIT`.