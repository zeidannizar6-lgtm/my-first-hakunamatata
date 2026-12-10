#!/usr/bin/env bash
# Updates the server to the newest version in your GitHub repository and keeps every shop's data.
#   sudo bash /opt/storefront/deploy/update-from-github.sh            (newest commit on the current branch)
# Works when the server was installed with "git clone". The database, photos, logins and settings are not in
# GitHub, so a pull never touches them. It backs up first, and if the new version doesn't start it goes back.
set -euo pipefail
APP=/opt/storefront
[ "$(id -u)" -eq 0 ] || { echo "Run as root: sudo bash $0"; exit 1; }
[ -d "$APP/.git" ] || { echo "$APP wasn't installed from GitHub (no .git folder). Use deploy/update.sh with a package instead."; exit 1; }
set -a; . "$APP/.env"; set +a
BUN=/home/storefront/.bun/bin/bun
git_() { su - storefront -c "cd $APP && git $*"; }

echo "==> Backing up first"
"$APP/deploy/backup.sh"
OLD=$(git_ rev-parse HEAD)

echo "==> Getting the newest version from GitHub"
git_ fetch --quiet origin
git_ merge --ff-only --quiet '@{u}' || { echo "!! The server's copy has its own changes, so it can't update by itself. Nothing was changed."; exit 1; }
NEW=$(git_ rev-parse HEAD)
[ "$OLD" != "$NEW" ] || { echo "==> Already up to date."; exit 0; }
find "$APP/stores" -maxdepth 2 \( -name 'owner-login.txt' -o -name 'staff-login.txt' \) -delete 2>/dev/null || true

back() {
  echo "!! $1 Going back to ${OLD:0:7}."
  git_ reset --hard --quiet "$OLD"
  su - storefront -c "cd $APP && $BUN install --production" || true
  systemctl restart storefront
  echo "Old version restored. See what went wrong with: journalctl -u storefront -n 80"
  exit 1
}
su - storefront -c "cd $APP && $BUN install --production" || back "Couldn't install the new version's libraries."

echo "==> Restarting"
systemctl restart storefront
for i in $(seq 1 20); do curl -fs -o /dev/null -H "Host: $OPERATOR_HOST" http://127.0.0.1:3000/login && { echo "==> Updated to ${NEW:0:7}. The shops are running."; exit 0; }; sleep 1; done
back "The new version didn't start."
