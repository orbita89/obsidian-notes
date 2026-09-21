1. Узнать у каких продуктов удалены картинки или замены
2. Узнать точный путь
3. Далее нужно скачать выбраные картинки 
```
#!/bin/bash

# -----------------------------
# CONFIG
# -----------------------------
NAMESPACE="magento-admin"
POD="magento-admin-7874c9cbc5-6ll64"
CONTAINER="unit"

REMOTE_BASE="/var/www/html/media"
LOCAL_BASE="./downloaded_media"

INPUT_FILE="paths.txt"

PARALLEL_JOBS=10

# -----------------------------
# DOWNLOAD FUNCTION
# -----------------------------
download_file() {
    local relative_path="$1"

    # trim spaces
    relative_path=$(echo "$relative_path" | xargs)

    if [[ -z "$relative_path" ]]; then
        return
    fi

    remote_path="${REMOTE_BASE}/${relative_path}"
    local_path="${LOCAL_BASE}/${relative_path}"

    mkdir -p "$(dirname "$local_path")"

    echo "Downloading: $relative_path"

    kubectl cp \
        "${NAMESPACE}/${POD}:${remote_path}" \
        "${local_path}" \
        -c "${CONTAINER}" \
        >/dev/null 2>&1

    if [[ $? -eq 0 ]]; then
        echo "[OK] $relative_path"
    else
        echo "[FAILED] $relative_path" >> failed.log
    fi
}

export -f download_file
export NAMESPACE POD CONTAINER REMOTE_BASE LOCAL_BASE

mkdir -p "${LOCAL_BASE}"

cat "${INPUT_FILE}" | \
    xargs -P "${PARALLEL_JOBS}" -I {} \
    bash -c 'download_file "$@"' _ {}

echo "Done!"
echo "Failed files in failed.log"
```

1. Скачиные картинки по пути нужно установить заного откуда они удалились получаеться нужно зайти на прод
   ```
   
#!/bin/bash

# -----------------------------
# CONFIG
# -----------------------------
NAMESPACE="magento-admin"
POD="magento-admin-7874c9cbc5-6ll64"
CONTAINER="unit"

LOCAL_BASE="./downloaded_media"
REMOTE_BASE="/var/www/html/media"

PARALLEL_JOBS=10

# -----------------------------
# UPLOAD FUNCTION
# -----------------------------
upload_file() {
    local local_file="$1"

    if [[ ! -f "$local_file" ]]; then
        return
    fi

    relative_path="${local_file#${LOCAL_BASE}/}"
    remote_path="${REMOTE_BASE}/${relative_path}"

    remote_dir=$(dirname "$remote_path")

    echo "Uploading: $relative_path"

    # create remote directory
    kubectl exec \
        -n "${NAMESPACE}" \
        "${POD}" \
        -c "${CONTAINER}" -- \
        mkdir -p "${remote_dir}" \
        >/dev/null 2>&1

    # upload file
    kubectl cp \
        "${local_file}" \
        "${NAMESPACE}/${POD}:${remote_path}" \
        -c "${CONTAINER}" \
        >/dev/null 2>&1

    if [[ $? -eq 0 ]]; then
        echo "[OK] $relative_path"
    else
        echo "[FAILED] $relative_path" >> failed_upload.log
    fi
}

export -f upload_file
export NAMESPACE POD CONTAINER LOCAL_BASE REMOTE_BASE

find "${LOCAL_BASE}" -type f | \
    xargs -P "${PARALLEL_JOBS}" -I {} \
    bash -c 'upload_file "$@"' _ {}

echo "Upload finished!"
echo "Failed uploads: failed_upload.log"
   ```
   
   Это способ должен полностью вернуть все картинки но есть только один не большой риск дубликатов по позиция так что это начало скрипта возможно его нужно доделать 