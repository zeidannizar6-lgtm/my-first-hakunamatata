#!/usr/bin/env bash
# One-command setup of the whole platform on a fresh Ubuntu (22.04 / 24.04) or Debian 12 server.
#
#   1. Upload the package made by MAKE-SERVER-PACKAGE.bat:   scp server-package.tgz root@YOUR_SERVER_IP:/root/
#   2. On the server:   mkdir -p /opt/storefront && tar -xzf /root/server-package.tgz -C /opt/storefront
#   3. Run:             sudo bash /opt/storefront/deploy/install.sh
#
# It asks four questions (your panel address, your email, your operator login, whether to load the shops in the
# stores folder) and does the rest: web server with automatic HTTPS (Caddy), Bun, the app as a service that
# restarts by itself, a firewall, and a nightly backup. Safe to run again: it keeps the existing settings and data.
#
# For an unattended run, set these first: OPERATOR_HOST, ACME_EMAIL, OPERATOR_EMAIL, OPERATOR_PASSWORD,
# IMPORT_STORES=yes|no, ENABLE_FIREWALL=yes|no, CONNECT=caddy|cloudflare, CLOUDFLARE_TUNNEL_TOKEN.
#
# From GitHub instead of a package:
#   git clone https://github.com/YOU/REPO /opt/storefront && sudo bash /opt/storefront/deploy/install.sh
#
# Two ways for visitors to reach the server (asked once):
#   caddy       this server gets the padlock certificates itself; domains point to the server's IP address
#   cloudflare  through a Cloudflare Tunnel: no open web ports, Cloudflare gives the padlock, and the domains
#               live in your Cloudflare account (see docs/CLOUDFLARE.md)
set -euo pipefail

APP=/opt/storefront
USER_NAME=storefront
say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*"; }
ask() { # ask VAR "question" "default"
  local var=$1 q=$2 def=${3:-} ans
  if [ -n "${!var:-}" ]; then return; fi
  if [ -t 0 ]; then read -r -p "$q${def:+ [$def]}: " ans; else ans=""; fi
  printf -v "$var" '%s' "${ans:-$def}"
}

[ "$(id -u)" -eq 0 ] || { echo "Run this as root: sudo bash $0"; exit 1; }
. /etc/os-release 2>/dev/null || true
case "${ID:-}" in ubuntu|debian) ;; *) warn "This script is made for Ubuntu or Debian (found: ${PRETTY_NAME:-unknown}). Continuing anyway." ;; esac

# The package may have been unpacked somewhere else: move it into place
HERE=$(cd "$(dirname "$0")/.." && pwd)
if [ "$HERE" != "$APP" ]; then
  say "Copying the program to $APP"
  mkdir -p "$APP"
  cp -a "$HERE/." "$APP/"
fi
[ -f "$APP/src/server.ts" ] || { echo "Can't find the program in $APP (src/server.ts is missing)."; exit 1; }

if [ -f "$APP/.env" ] && grep -q '^BEHIND_CLOUDFLARE=1' "$APP/.env"; then CONNECT=${CONNECT:-cloudflare}; fi
ask CONNECT "How will visitors reach this server? caddy = this server gets the padlocks itself, cloudflare = through a Cloudflare tunnel" "caddy"
case "$CONNECT" in caddy|cloudflare) ;; *) echo "Answer caddy or cloudflare."; exit 1 ;; esac
CF=$([ "$CONNECT" = "cloudflare" ] && echo 1 || echo 0)

say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https sqlite3 unzip openssl ufw cron git

if [ "$CONNECT" = "caddy" ] && ! command -v caddy >/dev/null 2>&1; then
  say "Installing Caddy (the web server that gets the padlock certificates)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

if ! id "$USER_NAME" >/dev/null 2>&1; then
  say "Creating the '$USER_NAME' user (the shop never runs as root)"
  useradd --system --create-home --shell /bin/bash "$USER_NAME"
fi
BUN=/home/$USER_NAME/.bun/bin/bun
if [ ! -x "$BUN" ]; then
  say "Installing Bun (the program that runs the shops)"
  su - "$USER_NAME" -c 'curl -fsSL https://bun.sh/install | bash'
fi

mkdir -p "$APP/data" "$APP/uploads"
# a package must never carry logins from the laptop
find "$APP/stores" -maxdepth 2 \( -name 'owner-login.txt' -o -name 'staff-login.txt' \) -delete 2>/dev/null || true
rm -rf "$APP/passwords" "$APP/demo-login.txt" "$APP/operator-login.txt"
chown -R "$USER_NAME:$USER_NAME" "$APP"

say "Installing the program's libraries"
su - "$USER_NAME" -c "cd $APP && $BUN install --production"

# ---------- settings (.env) ----------
if [ ! -f "$APP/.env" ]; then
  say "Settings"
  ask OPERATOR_HOST "Address of YOUR operator panel, e.g. admin.yourname.com" ""
  ask ACME_EMAIL "Your email (for padlock certificate notices)" ""
  [ -n "$OPERATOR_HOST" ] && [ -n "$ACME_EMAIL" ] || { echo "Both answers are needed. Run the script again."; exit 1; }
  IP=$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
  cat > "$APP/.env" <<EOF
NODE_ENV=production
PORT=3000
APP_SECRET=$(openssl rand -base64 36 | tr -d '\n')
OPERATOR_HOST=$OPERATOR_HOST
SERVER_IP=$IP
ACME_EMAIL=$ACME_EMAIL
DB_PATH=$APP/data/store.db
UPLOAD_DIR=$APP/uploads
STORE_FILES_DIR=
BEHIND_CLOUDFLARE=$CF
EOF
  chown "$USER_NAME:$USER_NAME" "$APP/.env"; chmod 600 "$APP/.env"
else
  say "Keeping the existing settings in $APP/.env"
fi
# keep .env in step with the answer (an older .env may not have the line yet)
if grep -q '^BEHIND_CLOUDFLARE=' "$APP/.env"; then sed -i "s/^BEHIND_CLOUDFLARE=.*/BEHIND_CLOUDFLARE=$CF/" "$APP/.env"
else echo "BEHIND_CLOUDFLARE=$CF" >> "$APP/.env"; fi
set -a; . "$APP/.env"; set +a

# ---------- web server ----------
if [ "$CONNECT" = "caddy" ]; then
  say "Setting up Caddy for $OPERATOR_HOST and every shop domain"
  sed -e "s|{\$OPERATOR_HOST}|$OPERATOR_HOST|g" -e "s|{\$ACME_EMAIL}|$ACME_EMAIL|g" "$APP/deploy/Caddyfile" > /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
fi

# ---------- the app as a service ----------
say "Starting the shops as a service"
cp "$APP/deploy/storefront.service" /etc/systemd/system/storefront.service
systemctl daemon-reload
systemctl enable --now storefront
systemctl restart storefront
for i in $(seq 1 20); do curl -fs -o /dev/null -H "Host: $OPERATOR_HOST" http://127.0.0.1:3000/login && break; sleep 1; done
curl -fs -o /dev/null -H "Host: $OPERATOR_HOST" http://127.0.0.1:3000/login || { warn "The program didn't answer. See: journalctl -u storefront -n 50"; exit 1; }
if [ "$CONNECT" = "caddy" ]; then
  systemctl enable --now caddy
  systemctl reload caddy || systemctl restart caddy
else
  bash "$APP/deploy/cloudflare-tunnel.sh"
fi

# ---------- operator login ----------
if [ -z "$(sqlite3 "$DB_PATH" "SELECT 1 FROM users WHERE role = 'operator' LIMIT 1" 2>/dev/null || true)" ]; then
  say "Your operator login (for $OPERATOR_HOST)"
  ask OPERATOR_EMAIL "Your email for logging in" "$ACME_EMAIL"
  OPERATOR_PASSWORD=${OPERATOR_PASSWORD:-}
  if [ -z "${OPERATOR_PASSWORD:-}" ] && [ -t 0 ]; then
    while :; do
      read -r -s -p "Choose a password (at least 12 characters): " OPERATOR_PASSWORD; echo
      [ ${#OPERATOR_PASSWORD} -ge 12 ] && break; echo "Too short."
    done
  fi
  [ ${#OPERATOR_PASSWORD} -ge 12 ] || { echo "A password of 12+ characters is needed (OPERATOR_PASSWORD)."; exit 1; }
  # passed as arguments, never pasted into a command line, so any character in the password is safe
  runuser -u "$USER_NAME" -- env HOME="/home/$USER_NAME" bash -c 'cd "$1" && set -a && . ./.env && set +a && exec "$2" src/seed/operator.ts "$3" "$4"' _ "$APP" "$BUN" "$OPERATOR_EMAIL" "$OPERATOR_PASSWORD" >/dev/null
  echo "Operator login created for $OPERATOR_EMAIL"
fi

# ---------- shops in the stores folder ----------
if ls "$APP"/stores/*/store.json >/dev/null 2>&1; then
  ask IMPORT_STORES "Load the shops from the stores folder now (fresh, without the laptop's test orders)? yes/no" "yes"
  if [ "$IMPORT_STORES" = "yes" ]; then
    say "Loading shops"
    su - "$USER_NAME" -c "cd $APP && set -a && . ./.env && set +a && $BUN src/seed/import-store.ts --all stores"
    LOGINS=/root/shop-logins.txt
    : > "$LOGINS"; chmod 600 "$LOGINS"
    for f in "$APP"/stores/*/owner-login.txt; do
      [ -f "$f" ] || continue
      { echo "== $(basename "$(dirname "$f")")"; grep -E '^(Email|Password):' "$f"; echo; } >> "$LOGINS"
      rm -f "$f"
    done
    [ -s "$LOGINS" ] && echo "Shop owner logins saved in $LOGINS (only root can read it)."
  fi
fi

# ---------- firewall ----------
ask ENABLE_FIREWALL "Turn on the firewall (allows only SSH, web and HTTPS)? yes/no" "yes"
if [ "$ENABLE_FIREWALL" = "yes" ]; then
  ufw allow OpenSSH >/dev/null
  # through a Cloudflare tunnel the server opens no web ports at all
  if [ "$CONNECT" = "caddy" ]; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
  ufw --force enable >/dev/null
  say "Firewall on"
fi

# ---------- nightly backup ----------
chmod +x "$APP/deploy/"*.sh
echo "30 3 * * * root $APP/deploy/backup.sh >/var/log/storefront-backup.log 2>&1" > /etc/cron.d/storefront-backup
say "Nightly backup at 03:30 into /var/backups/storefront (14 days kept)"

if [ "$CONNECT" = "cloudflare" ]; then cat <<EOF

=====================================================================
 Done. The platform is running behind your Cloudflare tunnel.

 In Cloudflare: Zero Trust -> Networks -> Tunnels -> your tunnel -> Public hostnames.
 Add one public hostname per address, each with  Service: HTTP  URL: localhost:3000
   - $OPERATOR_HOST   (the login page for everyone: https://$OPERATOR_HOST/login)
   - each shop's domain, and its www
 Then in your panel: open the shop -> Domains and copies -> add the same domain.
 Full steps: docs/CLOUDFLARE.md

 Useful:
  status:   systemctl status storefront cloudflared
  logs:     journalctl -u storefront -n 50
  update from GitHub:  sudo bash $APP/deploy/update-from-github.sh
  backup:   sudo $APP/deploy/backup.sh
=====================================================================
EOF
  exit 0
fi

cat <<EOF

=====================================================================
 Done. The platform is running.

 Your operator panel:  https://$OPERATOR_HOST/login
   (works as soon as $OPERATOR_HOST points to this server: $SERVER_IP)

 Next:
  1. At your domain company, add an A record for $OPERATOR_HOST -> $SERVER_IP
  2. For each shop's domain, add A records for @ and www -> $SERVER_IP
  3. In the operator panel, open the shop -> Domains and copies -> add its domain
     The padlock (HTTPS) arrives by itself within a minute.

 Useful:
  status:   systemctl status storefront
  logs:     journalctl -u storefront -n 50
  update:   sudo bash $APP/deploy/update.sh /root/server-package.tgz
            (installed from GitHub?  sudo bash $APP/deploy/update-from-github.sh)
  backup:   sudo $APP/deploy/backup.sh
=====================================================================
EOF
