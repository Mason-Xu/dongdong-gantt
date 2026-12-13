#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
"$SCRIPT_DIR/backup.sh"
cd "$SCRIPT_DIR/.."
docker compose up -d --build
echo "Zero-data-loss upgrade completed!"
