#!/usr/bin/env bash
# Uploads everything to the server and installs it. Run from Git Bash on your PC:
#   bash deploy/deploy.sh <server-ip> <path-to-key.pem> <domain|auto>
# domain "auto" = a free address made from the IP (1-2-3-4.sslip.io) if you have no domain yet.
# Again later for updates: same command (the server's database is kept). SKIP_DB=1 skips the database copy.
set -euo pipefail
IP="$1"; KEY="$2"; DOMAIN="${3:-auto}"
[ "$DOMAIN" = auto ] && DOMAIN="${IP//./-}.sslip.io"

HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"
# the websites and the AI service now live inside the project (they used to be next to it on the Desktop)
WEB="$ROOT/web"; AI="$ROOT/ai-service"
OUT="$HERE/.out"; mkdir -p "$OUT"
SSH=/c/Windows/System32/OpenSSH/ssh.exe; SCP=/c/Windows/System32/OpenSSH/scp.exe
WKEY="$(cygpath -w "$KEY")"
# Windows OpenSSH refuses keys other users can read
icacls "$WKEY" /inheritance:r /grant:r "$USERNAME:R" >/dev/null
OPTS=(-i "$WKEY" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30)

echo "==> settings for $DOMAIN"
node "$HERE/make-env.mjs" "$DOMAIN"

if [ "${SKIP_DB:-}" != 1 ]; then
  echo "==> copying the database"
  DBURI="$(grep -E '^db_uri' "$ROOT/.env.development" | head -1 | cut -d= -f2- | tr -d '"\r')"
  "/c/Program Files/PostgreSQL/18/bin/pg_dump.exe" -Fc --no-owner --no-privileges -d "$DBURI" -f "$OUT/its_final.dump"
fi

echo "==> packing the code"
STAGE="$OUT/stage"; rm -rf "$STAGE"; mkdir -p "$STAGE/backend" "$STAGE/ai-service" "$STAGE/web"
tar -C "$ROOT" --exclude=./node_modules --exclude='.env*' --exclude=./.git --exclude=./deploy/.out --exclude=./web --exclude=./ai-service -cf - . | tar -C "$STAGE/backend" -xf -
tar -C "$AI" --exclude=./venv --exclude=./.git --exclude='__pycache__' --exclude=./tests -cf - . | tar -C "$STAGE/ai-service" -xf -
tar -C "$WEB" --exclude=.git --exclude=.gitignore --exclude=README.txt --exclude="*.md" -cf - arrive-local arrive-admin | tar -C "$STAGE/web" -xf -
tar -C "$STAGE" -czf "$OUT/arrive.tar.gz" backend ai-service web
rm -rf "$STAGE"

echo "==> uploading to $IP"
"$SSH" "${OPTS[@]}" "ubuntu@$IP" "rm -rf /tmp/arrive && mkdir -p /tmp/arrive"
FILES=("$OUT/arrive.tar.gz" "$OUT/.env.production" "$OUT/dbpass" "$HERE/setup-server.sh" "$HERE/ecosystem.config.cjs" "$HERE/nginx.conf.template")
[ -f "$OUT/its_final.dump" ] && [ "${SKIP_DB:-}" != 1 ] && FILES+=("$OUT/its_final.dump")
WFILES=(); for f in "${FILES[@]}"; do WFILES+=("$(cygpath -w "$f")"); done
"$SCP" "${OPTS[@]}" "${WFILES[@]}" "ubuntu@$IP:/tmp/arrive/"

echo "==> installing on the server (5-10 minutes the first time)"
"$SSH" "${OPTS[@]}" "ubuntu@$IP" "sudo bash /tmp/arrive/setup-server.sh $DOMAIN"
