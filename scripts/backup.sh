#!/usr/bin/env bash
# Nightly MongoDB backup for the production compose stack.
# Usage: ./scripts/backup.sh [backup-dir]   (default ./backups)
# Reads MONGO_ROOT_USER/PASSWORD from .env.prod. Schedule with cron, e.g.:
#   15 3 * * * cd /opt/wassel && ./scripts/backup.sh >> backups/backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP_DIR="${1:-./backups}"
mkdir -p "$BACKUP_DIR"
set -a; # shellcheck disable=SC1091
source .env.prod; set +a
STAMP="$(date +%Y%m%d-%H%M%S)"
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T mongo \
  mongodump --username "$MONGO_ROOT_USER" --password "$MONGO_ROOT_PASSWORD" \
  --authenticationDatabase admin --db wassel_cod --archive --gzip \
  > "$BACKUP_DIR/wassel-$STAMP.archive.gz"
# Keep 14 days of backups.
find "$BACKUP_DIR" -name 'wassel-*.archive.gz' -mtime +14 -delete
echo "Backup written: $BACKUP_DIR/wassel-$STAMP.archive.gz"
echo "Restore: docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T mongo mongorestore --username \$MONGO_ROOT_USER --password \$MONGO_ROOT_PASSWORD --authenticationDatabase admin --archive --gzip < FILE"
