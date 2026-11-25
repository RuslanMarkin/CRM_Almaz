#!/usr/bin/env bash
set -euo pipefail

SERVER_HOST="2.56.127.236"
SERVER_USER="root"
REMOTE_DIR="/opt/almaz"
SNAPSHOT_DIR="${REMOTE_DIR}/backups/pre-sale-spec-ttn"
RESTORE_DB="${1:-}"

echo "==> Откат сервера ${SERVER_HOST} к точке pre-sale-spec-ttn..."
ssh "${SERVER_USER}@${SERVER_HOST}" "set -euo pipefail
  test -f '${SNAPSHOT_DIR}/code.tar.gz'
  docker image inspect logistics-docs:rollback-pre-sale-spec-ttn >/dev/null

  echo '1. Восстановление файлов приложения...'
  find '${REMOTE_DIR}' -mindepth 1 -maxdepth 1 \
    ! -name 'backups' \
    ! -name 'app.env' \
    ! -name '.env' \
    ! -name 'node_modules' \
    -exec rm -rf {} +
  tar -xzf '${SNAPSHOT_DIR}/code.tar.gz' -C '${REMOTE_DIR}'

  if [ '${RESTORE_DB}' = '--with-db' ]; then
    echo '2. Восстановление базы данных MySQL из дампа...'
    gzip -dc '${SNAPSHOT_DIR}/db.sql.gz' | docker exec -i almaz_mysql sh -c 'MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" mysql -u root \"\${MYSQL_DATABASE:-logistics_docs}\"'
  fi

  echo '3. Переключение Docker-образа и перезапуск контейнера almaz_app...'
  docker tag logistics-docs:rollback-pre-sale-spec-ttn logistics-docs:latest
  cd '${REMOTE_DIR}' && docker compose up -d --no-deps app
"

sleep 4
curl -sf "http://${SERVER_HOST}/api/health" >/dev/null && echo "✓ Откат завершён, /api/health отвечает ok"
