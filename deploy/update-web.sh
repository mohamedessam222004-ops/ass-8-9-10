#!/usr/bin/env bash
# Updates ONLY the two websites on the server (web/arrive-local + web/arrive-admin).
# The backend, the AI service, the database and everyone's sign-in stay as they are, and nothing is restarted
# (nginx serves these files directly). Use deploy.sh instead when the backend code changed.
#
# Run from Git Bash on your PC:
#   bash deploy/update-web.sh <server-ip> <path-to-key.pem>
#
# Before uploading, raise the ?v=N number in the html files when CSS/JS changed: nginx tells browsers to keep
# CSS/JS for 7 days, and a new number makes them download the new files right away.
# The live server (arrive-eg.duckdns.org) was set up by hand: nginx serves /home/ubuntu/web/arrive-local and
# /home/ubuntu/web/arrive-admin (not /opt/arrive, which deploy.sh would use). Change W below if that ever changes.
# Undo (on the server): the previous version is kept as /home/ubuntu/web/arrive-local.old (and arrive-admin.old).
set -euo pipefail
IP="${1:?usage: bash deploy/update-web.sh <server-ip> <path-to-key.pem>}"
KEY="${2:?usage: bash deploy/update-web.sh <server-ip> <path-to-key.pem>}"

HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"
WEB="$ROOT/web"; OUT="$HERE/.out"; mkdir -p "$OUT"
SSH=/c/Windows/System32/OpenSSH/ssh.exe; SCP=/c/Windows/System32/OpenSSH/scp.exe
WKEY="$(cygpath -w "$KEY")"
# Windows OpenSSH refuses keys other users can read
icacls "$WKEY" /inheritance:r /grant:r "$USERNAME:R" >/dev/null
OPTS=(-i "$WKEY" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30)

for d in arrive-local arrive-admin; do [ -f "$WEB/$d/index.html" ] || { echo "missing $WEB/$d/index.html"; exit 1; }; done

echo "==> packing the websites"
tar -C "$WEB" --exclude=.git --exclude=.gitignore --exclude=README.txt --exclude="*.md" -czf "$OUT/web.tar.gz" arrive-local arrive-admin

echo "==> uploading to $IP"
"$SCP" "${OPTS[@]}" "$(cygpath -w "$OUT/web.tar.gz")" "ubuntu@$IP:/tmp/arrive-web.tar.gz"

echo "==> replacing the files on the server"
"$SSH" "${OPTS[@]}" "ubuntu@$IP" 'sudo bash -s' <<'REMOTE'
set -euo pipefail
W=/home/ubuntu/web
T="$(mktemp -d)"
tar -xzf /tmp/arrive-web.tar.gz -C "$T"
for s in arrive-local arrive-admin; do
  rm -rf "$W/$s.old"
  [ -d "$W/$s" ] && mv "$W/$s" "$W/$s.old"
  mv "$T/$s" "$W/$s"
  # files that live only on the server (the Android APK in download/) are carried over from the previous version
  if [ -d "$W/$s.old/download" ] && [ ! -d "$W/$s/download" ]; then cp -a "$W/$s.old/download" "$W/$s/"; fi
  # security: no git folders, notes or old backups left inside the served folders
  rm -rf "$W/$s/.git" "$W/$s.old/.git" "$W/$s/.gitignore" "$W/$s/README.txt"
done
rm -rf "$W/arrive-local/arrive-local-backup-original"
# the APK lives only on the server (download/ is not in the repo): carry it over from the previous version
if [ -d "$W/arrive-local.old/download" ] && [ ! -e "$W/arrive-local/download" ]; then
  cp -a "$W/arrive-local.old/download" "$W/arrive-local/download"
  echo "   kept download/ (APK) from the previous version"
fi
# the live nginx was set up by hand: hide dotfiles (.git/.env) if it does not already
if ! grep -rqs 'arrive-hidden.conf' /etc/nginx/sites-enabled/ && ! grep -rqsE 'location ~ /\\\.' /etc/nginx/sites-enabled/; then
  echo "   WARNING: nginx serves hidden files (.git, .env). Add this line inside every 'server {' block of the websites:"
  echo "            location ~ /\\. { deny all; return 404; }"
fi
chown -R ubuntu:ubuntu "$W/arrive-local" "$W/arrive-admin"
chmod -R a+rX "$W/arrive-local" "$W/arrive-admin"
rm -rf "$T" /tmp/arrive-web.tar.gz
echo "   website files: $(find "$W/arrive-local" -type f | wc -l)   admin files: $(find "$W/arrive-admin" -type f | wc -l)"
echo "   version in index.html: $(grep -o '?v=[0-9]*' "$W/arrive-local/index.html" | head -1)"
nginx -t -q && echo "   nginx OK (no restart needed)"
REMOTE
rm -f "$OUT/web.tar.gz"
echo -e "\nDONE. Open the site and press Ctrl+F5 once to be sure you see the new version."
