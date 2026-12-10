# Putting the shops online

> Using Cloudflare and GitHub? Follow [CLOUDFLARE.md](CLOUDFLARE.md) instead: same server, installed from GitHub,
> reached through a Cloudflare Tunnel.

One rented Linux server runs every shop you sell, plus your private operator panel. The first time takes
about 30 minutes, most of it waiting. Everything private (logins, the laptop's database and test orders)
stays on your laptop.

## What you need

- A server with **Ubuntu 24.04**, 2 CPUs and 4 GB of memory (about €6 a month at Hetzner; check the price on the day).
  You get its **IP address** and a **root password** (or SSH key) by email.
- A domain for your panel, for example `admin.yourname.com`, and each shop's own domain.

## First time

1. **Point the domains at the server.** At your domain company, add an `A` record:
   - `admin.yourname.com` → the server's IP
   - for each shop: `@` and `www` → the server's IP
2. **Make the package.** In the project folder, double-click **MAKE-SERVER-PACKAGE.bat**.
   It puts `server-package.tgz` on your Desktop, without the private folders.
3. **Send it.** Open PowerShell on the Desktop and type:
   ```
   scp server-package.tgz root@YOUR_SERVER_IP:/root/
   ```
4. **Log in to the server:**
   ```
   ssh root@YOUR_SERVER_IP
   ```
5. **Unpack and install:**
   ```
   mkdir -p /opt/storefront && tar -xzf /root/server-package.tgz -C /opt/storefront
   bash /opt/storefront/deploy/install.sh
   ```
   It asks:
   - your panel address (`admin.yourname.com`)
   - your email (for the padlock certificates)
   - your operator email and a password of 12 or more characters
   - whether to load the shops in the `stores` folder (yes = Al Hafiri goes up fresh, without test orders)
   - whether to turn on the firewall (yes)

   It installs everything else by itself: the web server with automatic HTTPS (Caddy), Bun, the shops
   as a service that restarts after a crash or a reboot, and a nightly backup.
6. **Open the login page:** `https://admin.yourname.com/login`. It is the one login page for everyone:
   you land in your operator panel, a shop owner lands in their shop's full panel, and staff land in
   their shop's simple panel. Owners can also still log in at their own shop address + `/admin`.
7. **Give each shop its domain:** in the panel, open the shop → **Domains and copies** → add the domain.
   The padlock arrives by itself within a minute.
8. **Shop owner logins** from step 5 are in `/root/shop-logins.txt` on the server
   (`cat /root/shop-logins.txt`). Change the owner's email to their real one in the operator panel,
   then send them the login page address (`https://admin.yourname.com/login`) and their password.

## Moving a shop with its orders and customers instead

If a shop already has real orders on your laptop: in the laptop's operator panel open the shop →
**Domains and copies** → **Download the whole store**; then in the server's panel → **Upload a store**.

## Updating later

When you get new files: double-click **MAKE-SERVER-PACKAGE.bat** again, send the package (step 3), then on the server:

```
bash /opt/storefront/deploy/update.sh /root/server-package.tgz
```

It backs up first, keeps every shop's data and settings, and puts the old version back by itself if the new one doesn't start.

## Every day

| What | Command on the server |
| --- | --- |
| Is it running? | `systemctl status storefront` |
| What went wrong? | `journalctl -u storefront -n 50` |
| Padlock problems | `journalctl -u caddy -n 50` |
| Backup now | `/opt/storefront/deploy/backup.sh` |
| Backups kept | `/var/backups/storefront` (14 days). Also turn on your provider's snapshots, so a copy lives off the server. |
| Restart | `systemctl restart storefront` |

## Tested

The install and update scripts were run start to finish on a test machine with the outside parts
(downloads, Caddy, the firewall) stood in for: the settings file, operator login, loading Al Hafiri,
the service start, the backup and the update with automatic rollback all worked. Real HTTPS and the
firewall can only be checked on the rented server.
