#!/usr/bin/env bash
# Runs ON the Ubuntu server (as root). Safe to run again for updates: code is replaced, the database is kept.
# usage: sudo bash setup-server.sh your-domain.com
set -euo pipefail
DOMAIN="$1"
SRC=/tmp/arrive
APP=/opt/arrive
export DEBIAN_FRONTEND=noninteractive
log() { echo -e "\n==> $*"; }

log "swap (small servers need it for npm/pip)"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

log "system packages"
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg nginx python3-venv python3-pip certbot python3-certbot-nginx >/dev/null

if ! command -v psql >/dev/null || ! psql --version | grep -q ' 18'; then
  log "PostgreSQL 18"
  install -d /usr/share/postgresql-common/pgdg
  curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
  . /etc/os-release
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list
  apt-get update -qq && apt-get install -y -qq postgresql-18 >/dev/null
fi

if ! command -v node >/dev/null || ! node -v | grep -qE '^v(2[2-9]|[3-9][0-9])'; then
  log "Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
command -v pm2 >/dev/null || npm i -g pm2 --silent

log "app files"
id arrive >/dev/null 2>&1 || useradd -m -s /bin/bash arrive
mkdir -p "$APP"
# keep the python venv between updates
rm -rf "$APP/backend/src" "$APP/web"
tar -xzf "$SRC/arrive.tar.gz" -C "$APP"
install -m 600 "$SRC/.env.production" "$APP/backend/.env.production"
cp "$SRC/ecosystem.config.cjs" "$APP/ecosystem.config.cjs"
chown -R arrive:arrive "$APP"

log "database"
systemctl enable --now postgresql >/dev/null
DBPASS="$(cat "$SRC/dbpass")"
if ! sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='arrive'" | grep -q 1; then
  sudo -u postgres psql -qc "create user arrive"
fi
sudo -u postgres psql -qc "alter user arrive with password '$DBPASS'"
if ! sudo -u postgres psql -tAc "select 1 from pg_database where datname='its_final'" | grep -q 1; then
  sudo -u postgres createdb -O arrive its_final
  if [ -f "$SRC/its_final.dump" ]; then
    log "restoring your data"
    sudo -u postgres pg_restore --no-owner --no-privileges --role=arrive -d its_final "$SRC/its_final.dump" || echo "   (pg_restore finished with warnings)"
  fi
else
  echo "   database exists: kept as is"
fi

log "backend packages"
sudo -u arrive bash -c "cd $APP/backend && npm ci --omit=dev --no-audit --no-fund --loglevel=error"

log "AI service packages"
sudo -u arrive bash -c "cd $APP/ai-service && { [ -x venv/bin/python ] || python3 -m venv venv; } && venv/bin/pip install -q -r requirements.txt"

log "starting the servers (pm2)"
sudo -u arrive bash -c "cd $APP && pm2 startOrReload ecosystem.config.cjs --update-env && pm2 save" >/dev/null
env PATH="$PATH:/usr/bin" pm2 startup systemd -u arrive --hp /home/arrive >/dev/null

log "nginx"
sed "s/__DOMAIN__/$DOMAIN/g" "$SRC/nginx.conf.template" > /etc/nginx/sites-available/arrive
ln -sf /etc/nginx/sites-available/arrive /etc/nginx/sites-enabled/arrive
rm -f /etc/nginx/sites-enabled/default
nginx -t -q && systemctl reload nginx

log "https certificates"
if certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email --redirect \
     -d "$DOMAIN" -d "admin.$DOMAIN" -d "api.$DOMAIN" -d "admin-api.$DOMAIN" >/tmp/certbot.log 2>&1; then
  echo "   https OK"
else
  echo "   https NOT issued yet (usually: the domain does not point to this server yet). Run again later:"
  echo "   sudo certbot --nginx -d $DOMAIN -d admin.$DOMAIN -d api.$DOMAIN -d admin-api.$DOMAIN"
  tail -5 /tmp/certbot.log
fi

log "health"
sleep 6
for u in http://127.0.0.1:3000/health http://127.0.0.1:4000/health http://127.0.0.1:8000/health; do
  printf '   %s -> ' "$u"; curl -s -m 10 "$u" | head -c 120; echo
done
sudo -u arrive pm2 ls
rm -f "$SRC/.env.production" "$SRC/dbpass"
echo -e "\nDONE: https://$DOMAIN   admin: https://admin.$DOMAIN"
