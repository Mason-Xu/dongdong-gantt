#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT_DIR/.env"
  set +a
fi

resolve_path() {
  case "$1" in
    /*) echo "$1" ;;
    *)  echo "$ROOT_DIR/$1" ;;
  esac
}

DATA_ROOT="$(resolve_path "${DATA_DIR:-./data}")"
BACKUP_ROOT="$(resolve_path "${BACKUP_DIR:-./backups}")"

TS="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="$BACKUP_ROOT/backup-$TS"
mkdir -p "$OUT_DIR"

PG_USER="${POSTGRES_USER:-dongdong}"
PG_DB="${POSTGRES_DB:-dongdong_gantt}"
TMP_DUMP="/tmp/dd_backup_${TS}.dump"

echo "==> [1/2] Dumping PostgreSQL database..."
trap 'docker exec dongdong-db rm -f "$TMP_DUMP" >/dev/null 2>&1 || true' EXIT
docker exec dongdong-db pg_dump -U "$PG_USER" -d "$PG_DB" -Fc -f "$TMP_DUMP"
docker cp "dongdong-db:$TMP_DUMP" "$OUT_DIR/database.dump"
if [ ! -s "$OUT_DIR/database.dump" ]; then
  echo "ERROR: database dump is empty!" >&2
  exit 1
fi

UPLOADS_DIR="$DATA_ROOT/uploads"
if [ -d "$UPLOADS_DIR" ] && [ -n "$(ls -A "$UPLOADS_DIR" 2>/dev/null)" ]; then
  echo "==> [2/2] Archiving persistent uploads ($UPLOADS_DIR)..."
  tar -czf "$OUT_DIR/uploads.tar.gz" -C "$UPLOADS_DIR" .
else
  echo "==> [2/2] Uploads directory empty ($UPLOADS_DIR); skipping archive."
fi

echo "Backup saved to: $OUT_DIR"
