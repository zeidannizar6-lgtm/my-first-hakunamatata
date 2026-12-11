#!/bin/sh
# Start-up on a hosted server (Railway): load the shops from stores/, apply the private settings, run the site.
set -e
mkdir -p "$(dirname "${DB_PATH:-/data/store.db}")" "${UPLOAD_DIR:-/data/uploads}"
[ -n "$STORE_FILES_DIR" ] && mkdir -p "$STORE_FILES_DIR"
bun src/seed/import-store.ts --all stores || echo "Some shop folders could not be loaded (see above); starting anyway."
bun src/seed/boot.ts
exec bun src/server.ts
