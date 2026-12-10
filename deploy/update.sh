#!/usr/bin/env bash
# Puts a new version of the program on the server and keeps every shop's data.
#   sudo bash /opt/storefront/deploy/update.sh /root/server-package.tgz
# It backs up first, unpacks the new files (the database, photos and settings are never in the package),
# installs libraries, restarts, and checks the site answers. If it doesn't, it puts the old version back.
set -euo pipefail
APP=/opt/storefront
PKG=${1:-/root/server-package.tgz}
[ "$(id -u)" -eq 0 ] || { echo "Run as root: sudo bash $0 $PKG"; exit 1; }
[ -f "$PKG" ] || { echo "Package not found: $PKG"; exit 1; }
set -a; . "$APP/.env"; set +a
BUN=/home/storefront/.bun/bin/bun

echo "==> Backing up first"
"$APP/deploy/backup.sh"
OLD=/var/backups/storefront/program-$(date +%F-%H%M).tar.gz
tar -czf "$OLD" --exclude=./data --exclude=./uploads --exclude=./node_modules -C "$APP" .

echo "==> Unpacking the new version"
tar -xzf "$PKG" -C "$APP" --exclude=./.env --exclude=./data --exclude=./uploads
find "$APP/stores" -maxdepth 2 \( -name 'owner-login.txt' -o -name 'staff-login.txt' \) -delete 2>/dev/null || true
rm -rf "$APP/passwords"
chown -R storefront:storefront "$APP"
su - storefront -c "cd $APP && $BUN install --production"

echo "==> Restarting"
systemctl restart storefront
for i in $(seq 1 20); do curl -fs -o /dev/null -H "Host: $OPERATOR_HOST" http://127.0.0.1:3000/login && { echo "==> Updated. The shops are running."; exit 0; }; sleep 1; done

echo "!! The new version didn't start. Putting the old one back."
tar -xzf "$OLD" -C "$APP"
chown -R storefront:storefront "$APP"
systemctl restart storefront
echo "Old version restored. See what went wrong with: journalctl -u storefront -n 80"
exit 1
