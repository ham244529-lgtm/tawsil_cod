#!/usr/bin/env bash
# Restore a backup made by scripts/backup.sh into the production stack.
# Usage: ./scripts/restore.sh backups/wassel-YYYYMMDD-HHMMSS.archive.gz
# DESTRUCTIVE: --drop replaces current collections. Take a fresh backup
# first. Requires typing RESTORE to confirm (skip only with FORCE=1 in
# automation you control).
set -euo pipefail
cd "$(dirname "$0")/.."
FILE="${1:-}"
if [ -z "$FILE" ] || [ ! -s "$FILE" ]; then
  echo "Usage: $0 <backup.archive.gz> (file must exist and be non-empty)" >&2; exit 1
fi
gzip -t "$FILE"
if [ "${FORCE:-}" != "1" ]; then
  printf 'This REPLACES the current wassel_cod database with %s.\nType RESTORE to continue: ' "$FILE"
  read -r ANSWER
  [ "$ANSWER" = "RESTORE" ] || { echo "Aborted."; exit 1; }
fi
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T mongo \
  sh -c 'mongorestore --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip --drop' \
  < "$FILE"
echo "Restore finished. Verify: curl -fsS https://\$DOMAIN/api/health and check Finance balances."
