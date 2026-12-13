#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT_DIR/.env"
  set +a
fi

TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="$ROOT_DIR/backups/backup-$TS"
mkdir -p "$BACKUP_DIR"

PG_USER="${POSTGRES_USER:-dongdong}"
PG_DB="${POSTGRES_DB:-dongdong_gantt}"
TMP_DUMP="/tmp/dd_backup_${TS}.dump"

echo "==> [1/2] Dumping PostgreSQL database..."
trap 'docker exec dongdong-db rm -f "$TMP_DUMP" >/dev/null 2>&1 || true' EXIT
docker exec dongdong-db pg_dump -U "$PG_USER" -d "$PG_DB" -Fc -f "$TMP_DUMP"
docker cp "dongdong-db:$TMP_DUMP" "$BACKUP_DIR/database.dump"
if [ ! -s "$BACKUP_DIR/database.dump" ]; then
  echo "ERROR: database dump is empty!" >&2
  exit 1
fi

if [ -d "$ROOT_DIR/data/uploads" ] && [ -n "$(ls -A "$ROOT_DIR/data/uploads" 2>/dev/null)" ]; then
  echo "==> [2/2] Archiving persistent uploads..."
  tar -czf "$BACKUP_DIR/uploads.tar.gz" -C "$ROOT_DIR/data/uploads" .
else
  echo "==> [2/2] Uploads directory empty; skipping archive."
fi

echo "Backup saved to: $BACKUP_DIR"
