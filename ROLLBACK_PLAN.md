# План отката релиза: ревью фронтенда и бэкенда, вынос хардкода и очистка кода

## 1. Точка отката и состав релиза

- **Базовый стабильный коммит до релиза (`origin/main`)**: `db7aafd` (ветка отката: `backup/pre-review-cleanup`)
- **Влитые изменения в `main`**:
  - `889b274` — `refactor(backend): audit security, centralize config/constants, remove dead code`
  - `9a638ab` — `Refactor frontend: fix bugs, centralize config/constants, remove unused code`

## 2. Гарантия сохранности файлов и данных в БД

- **Схема и миграции БД (`drizzle/`) не изменялись**: `git diff db7aafd..HEAD -- drizzle/` пустой. Откат кода не требует down-миграций и не меняет структуру таблиц MySQL (`document_attachments`, `counterparties`, `contracts`, `specifications`, `deals`, `waybills`, `recovery_audit_log`).
- **Совместимость вложений (`document_attachments` и S3/MinIO)**:
  - Режим хранения по умолчанию (`ATTACHMENTS_STORAGE=database`) и все S3-переменные (`S3_BUCKET`, `S3_REGION` по умолчанию `us-east-1`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`) не менялись.
  - Формат хранения полностью совместим в обе стороны: как для сканов в MySQL (`dataUrl`), так и для объектов в S3/MinIO (`storageKey` вида `attachments/{entityType}/{entityId}/{uuid}-{fileName}`, presigned URL `900` с, лимит файла `15 МБ`, лимит тела запроса `25mb`).
  - Удаление вложений и сущностей выполняет только soft-delete (`deletedAt`) в транзакции с записью в `recovery_audit_log` — физическое удаление строк БД и объектов S3 не производится.

## 3. Сценарий 1 — Безопасный откат в Git (рекомендуемый)

Не переписывает историю `main`, отменяет оба коммита релиза одним новым коммитом:

```bash
git checkout main
git pull --ff-only origin main
git revert --no-commit 9a638ab 889b274
git commit -m "revert: rollback frontend/backend review and cleanup"
git push origin main
```

## 4. Сценарий 2 — Жёсткий откат к ветке `backup/pre-review-cleanup` (`db7aafd`)

Использовать только если требуется полностью вернуть историю `main` к коммиту `db7aafd`:

```bash
git checkout main
git reset --hard backup/pre-review-cleanup
git push --force-with-lease origin main
```

> Перед `--force-with-lease` убедитесь, что поверх релиза не было новых коммитов других разработчиков.

## 5. Сценарий 3 — Снимок и откат на VPS перед/после деплоя

Для снимка и восстановления состояния на сервере предусмотрены скрипты [scripts/save-server-rollback.sh](scripts/save-server-rollback.sh) и [scripts/rollback-server.sh](scripts/rollback-server.sh):

1. **Перед запуском `deploy.sh` на сервере** снимите свежий дамп MySQL (`--single-transaction --routines --events --hex-blob`) и тег текущего Docker-образа приложения (по аналогии с `scripts/save-server-rollback.sh`).
2. **Если потребуется откатить только код/образ на сервере без потери новых загруженных файлов в БД**, выполняйте восстановление кода и Docker-образа **без** флага `--with-db` (флаг `--with-db` перезаписывает текущую БД дампом и удалит записи/сканы, загруженные после снятия снимка).

## 6. Чек-лист проверки после отката

1. Проверить healthcheck приложения:
   ```bash
   curl -sf http://<host>/api/health
   ```
2. Войти в интерфейс и убедиться, что ранее загруженные сканы открываются и скачиваются (`GET /api/attachments/:id/file` и `GET /api/attachments/:id/file?inline=1`).
3. Проверить печать ТТН и договора.
4. Локально/в CI убедиться в прохождении проверок:
   ```bash
   pnpm check && pnpm test
   ```
