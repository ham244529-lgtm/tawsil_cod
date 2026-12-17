#!/usr/bin/env bash
# Nightly MongoDB backup for the production compose stack.
# Usage: ./scripts/backup.sh [backup-dir]   (default ./backups)
# Schedule with cron, e.g.:
#   15 3 * * * cd /opt/wassel && ./scripts/backup.sh >> backups/backup.log 2>&1
# Credentials are read from the mongo container's own environment, so the
# password never appears in this host's process list or shell history.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
BACKUP_DIR="${1:-./backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
TMP="$BACKUP_DIR/.wassel-$STAMP.archive.gz.tmp"
OUT="$BACKUP_DIR/wassel-$STAMP.archive.gz"
trap 'rm -f "$TMP"' ERR
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T mongo \
  sh -c 'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db wassel_cod --archive --gzip' \
  > "$TMP"
# A truncated/empty archive must never look like a good backup.
if [ ! -s "$TMP" ]; then echo "ERROR: backup is empty, discarding" >&2; exit 1; fi
gzip -t "$TMP"
mv "$TMP" "$OUT"
# Keep 14 days of backups.
find "$BACKUP_DIR" -name 'wassel-*.archive.gz' -mtime +14 -delete
echo "Backup written: $OUT ($(du -h "$OUT" | cut -f1))"
echo "Restore with: ./scripts/restore.sh $OUT"
