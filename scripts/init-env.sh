#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env"
DOMAIN=""
DEMO="false"
FORCE="false"

while [ $# -gt 0 ]; do
  case "$1" in
    --domain)
      DOMAIN="${2:-}"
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
      echo "Usage: $0 [--domain gantt.example.com] [--demo] [--force]"
      exit 1
      ;;
  esac
done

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

umask 077
cat > "$ENV_FILE" <<EOF
# Auto-generated production secrets (DO NOT commit to git)
APP_BIND_HOST=0.0.0.0
APP_PORT=8080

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
echo "  - POSTGRES_PASSWORD: 32-char random"
echo "  - JWT_SECRET: 64-char hex (256-bit)"
echo "  - SEED_DEMO: ${DEMO}"
if [ -n "$DOMAIN" ]; then
  echo "  - PUBLIC_DOMAIN: ${DOMAIN}"
  echo "Start with HTTPS: docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build"
fi
