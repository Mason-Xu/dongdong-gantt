#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="$ROOT_DIR/backups/backup-$TS"
mkdir -p "$BACKUP_DIR"

PG_USER="${POSTGRES_USER:-dongdong}"
PG_DB="${POSTGRES_DB:-dongdong_gantt}"

echo "==> [1/2] Dumping PostgreSQL database..."
docker exec dongdong-db pg_dump -U "$PG_USER" -d "$PG_DB" -Fc > "$BACKUP_DIR/database.dump"

if [ -d "$ROOT_DIR/data/uploads" ]; then
  echo "==> [2/2] Archiving persistent uploads..."
  tar -czf "$BACKUP_DIR/uploads.tar.gz" -C "$ROOT_DIR/data/uploads" .
fi

echo "Backup saved to: $BACKUP_DIR"
