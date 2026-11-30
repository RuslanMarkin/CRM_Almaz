#!/usr/bin/env bash
set -euo pipefail

SERVER_HOST="2.56.127.236"
SERVER_USER="root"
REMOTE_DIR="/opt/almaz"
SNAPSHOT_DIR="${REMOTE_DIR}/backups/pre-sale-spec-ttn"

echo "==> Сохранение точки отката на сервере ${SERVER_HOST} (${SNAPSHOT_DIR})..."
ssh "${SERVER_USER}@${SERVER_HOST}" "set -euo pipefail
  mkdir -p '${SNAPSHOT_DIR}'

  echo '1/3 Дамп базы MySQL...'
  docker exec almaz_mysql sh -c 'MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" mysqldump -u root --single-transaction --routines --events --hex-blob \"\${MYSQL_DATABASE:-logistics_docs}\"' | gzip -9 > '${SNAPSHOT_DIR}/db.sql.gz'
  gzip -t '${SNAPSHOT_DIR}/db.sql.gz'
  test -s '${SNAPSHOT_DIR}/db.sql.gz'

  echo '2/3 Архивация текущих файлов /opt/almaz...'
  tar -czf '${SNAPSHOT_DIR}/code.tar.gz' \
    --exclude='backups' \
    --exclude='node_modules' \
    --exclude='.git' \
    --exclude='.manus-logs' \
    --exclude='app.env' \
    --exclude='.env' \
    -C '${REMOTE_DIR}' .

  echo '3/3 Сохранение текущего Docker-образа приложения...'
  CURRENT_IMG=\$(docker inspect -f '{{.Image}}' almaz_app)
  docker tag \"\$CURRENT_IMG\" logistics-docs:rollback-pre-sale-spec-ttn

  ls -lh '${SNAPSHOT_DIR}'
  docker image ls logistics-docs:rollback-pre-sale-spec-ttn
"
echo "✓ Точка отката на сервере успешно сохранена."
