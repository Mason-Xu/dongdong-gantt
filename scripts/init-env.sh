#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"
DOMAIN=""
DATA_DIR="./data"
BACKUP_DIR="./backups"
DEMO="false"
FORCE="false"

while [ $# -gt 0 ]; do
  case "$1" in
    --domain)
      DOMAIN="${2:-}"
      shift 2
      ;;
    --data-dir)
      DATA_DIR="${2:-./data}"
      shift 2
      ;;
    --backup-dir)
      BACKUP_DIR="${2:-./backups}"
      shift 2
      ;;
    --demo)
      DEMO="true"
      shift
      ;;
    --force)
      FORCE="true"
      shift
      ;;
    *)
      echo "Usage: $0 [--domain gantt.example.com] [--data-dir /mnt/data/dongdong] [--backup-dir /mnt/backups/dongdong] [--demo] [--force]"
      exit 1
      ;;
  esac
done

# Strip trailing slash unless root '/'
DATA_DIR="${DATA_DIR%/}"
[ -z "$DATA_DIR" ] && DATA_DIR="./data"
BACKUP_DIR="${BACKUP_DIR%/}"
[ -z "$BACKUP_DIR" ] && BACKUP_DIR="./backups"

if [ -f "$ENV_FILE" ] && [ "$FORCE" != "true" ]; then
  echo "ERROR: $ENV_FILE already exists. Pass --force to overwrite." >&2
  exit 1
fi

if command -v openssl >/dev/null 2>&1; then
  PG_PASS="$(openssl rand -base64 36 | tr -dc 'A-Za-z0-9' | head -c 32)"
  JWT_SECRET="$(openssl rand -hex 32)"
else
  PG_PASS="$(head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)"
  JWT_SECRET="$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')"
fi

# Pre-create target data & backup directories
resolve_path() {
  case "$1" in
    /*) echo "$1" ;;
    *)  echo "$ROOT_DIR/$1" ;;
  esac
}
ABS_DATA_DIR="$(resolve_path "$DATA_DIR")"
ABS_BACKUP_DIR="$(resolve_path "$BACKUP_DIR")"
mkdir -p "$ABS_DATA_DIR/postgres" "$ABS_DATA_DIR/uploads" "$ABS_BACKUP_DIR"

umask 077
cat > "$ENV_FILE" <<EOF
# Auto-generated production secrets (DO NOT commit to git)
APP_BIND_HOST=0.0.0.0
APP_PORT=8080

# Custom persistent storage & backup directories
DATA_DIR=${DATA_DIR}
BACKUP_DIR=${BACKUP_DIR}

POSTGRES_USER=dongdong
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=dongdong_gantt

JWT_SECRET=${JWT_SECRET}
PUBLIC_DOMAIN=${DOMAIN}
CORS_ORIGINS=
COOKIE_SECURE=
SEED_DEMO=${DEMO}
EOF
chmod 600 "$ENV_FILE"

echo "Generated hardened .env at $ENV_FILE (permissions 600)"
echo "  - DATA_DIR:          ${ABS_DATA_DIR} (postgres/ + uploads/)"
echo "  - BACKUP_DIR:        ${ABS_BACKUP_DIR}"
echo "  - POSTGRES_PASSWORD: 32-char random"
echo "  - JWT_SECRET:        64-char hex (256-bit)"
echo "  - SEED_DEMO:         ${DEMO}"
if [ -n "$DOMAIN" ]; then
  echo "  - PUBLIC_DOMAIN:     ${DOMAIN}"
  echo "Start with HTTPS: docker compose -f docker-compose.release.yml -f docker-compose.prod.yml up -d"
fi
