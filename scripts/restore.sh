#!/usr/bin/env bash
set -euo pipefail
if [ $# -lt 1 ]; then
  echo "Usage: ./scripts/restore.sh <backup-folder>"
  exit 1
fi
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$1"
PG_USER="${POSTGRES_USER:-dongdong}"
PG_DB="${POSTGRES_DB:-dongdong_gantt}"

echo "==> [1/2] Restoring PostgreSQL database..."
docker exec -i dongdong-db pg_restore -U "$PG_USER" -d "$PG_DB" --clean --if-exists < "$BACKUP_DIR/database.dump"

if [ -f "$BACKUP_DIR/uploads.tar.gz" ]; then
  echo "==> [2/2] Restoring persistent uploads..."
  mkdir -p "$ROOT_DIR/data/uploads"
  tar -xzf "$BACKUP_DIR/uploads.tar.gz" -C "$ROOT_DIR/data/uploads"
fi

echo "Restore completed!"
