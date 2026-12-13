#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: ./scripts/restore.sh <backup-folder>"
  exit 1
fi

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
UPLOADS_DIR="$DATA_ROOT/uploads"

SRC_BACKUP_DIR="$1"
PG_USER="${POSTGRES_USER:-dongdong}"
PG_DB="${POSTGRES_DB:-dongdong_gantt}"
DUMP_PATH="$SRC_BACKUP_DIR/database.dump"
TMP_DUMP="/tmp/dd_restore.dump"

if [ ! -s "$DUMP_PATH" ]; then
  echo "ERROR: Missing or empty database dump: $DUMP_PATH" >&2
  exit 1
fi

cd "$ROOT_DIR"
cleanup() {
  docker exec dongdong-db rm -f "$TMP_DUMP" >/dev/null 2>&1 || true
  docker start dongdong-backend >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> [1/3] Stopping backend to release DB connections..."
docker stop dongdong-backend >/dev/null 2>&1 || true

echo "==> [2/3] Restoring PostgreSQL database..."
docker cp "$DUMP_PATH" "dongdong-db:$TMP_DUMP"
docker exec dongdong-db pg_restore -U "$PG_USER" -d "$PG_DB" \
  --clean --if-exists --no-owner --single-transaction --exit-on-error "$TMP_DUMP"

if [ -f "$SRC_BACKUP_DIR/uploads.tar.gz" ]; then
  echo "==> [3/3] Cleanly restoring persistent uploads into $UPLOADS_DIR..."
  mkdir -p "$UPLOADS_DIR"
  find "$UPLOADS_DIR" -mindepth 1 -delete
  tar -xzf "$SRC_BACKUP_DIR/uploads.tar.gz" -C "$UPLOADS_DIR"
fi

echo "Restore completed!"
