#!/usr/bin/env bash
# Nightly backup of the database and uploaded photos. Keeps 14 days.
# Install with: sudo crontab -e   →   30 3 * * * /opt/storefront/deploy/backup.sh
set -euo pipefail
APP=/opt/storefront
DEST=/var/backups/storefront
STAMP=$(date +%F)
mkdir -p "$DEST"
sqlite3 "$APP/data/store.db" ".backup '$DEST/store-$STAMP.db'"
tar -czf "$DEST/uploads-$STAMP.tar.gz" -C "$APP" uploads
find "$DEST" -type f -mtime +14 -delete
echo "Backup done: $DEST ($STAMP)"
