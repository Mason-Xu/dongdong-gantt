#!/bin/sh
set -e

mkdir -p /app/uploads

if [ "$(id -u)" = "0" ]; then
  chown -R node:node /app/uploads
  su-exec node:node npx prisma migrate deploy
  exec su-exec node:node node dist/main.js
else
  npx prisma migrate deploy
  exec node dist/main.js
fi
