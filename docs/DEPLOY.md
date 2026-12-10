# Putting the platform online

> **The easy way:** follow `docs/GO-LIVE.md`. `MAKE-SERVER-PACKAGE.bat` makes the package and `deploy/install.sh` does every step below by itself. This page is the manual version, for reference.

One small server runs every store. This guide uses an Ubuntu 24.04 VPS (DigitalOcean, Hetzner, Contabo, etc.). A 2 GB RAM server is enough for 10–20 small stores.

You'll need:
- the server's IP address and root login
- a domain for your operator panel, e.g. `admin.yourdomain.com`
- each store's domain (you or the store buys it)

## 1. Point the domains at the server

At each domain's registrar (Namecheap, GoDaddy, etc.), add DNS records:

| Type | Name | Value |
|---|---|---|
| A | `@` | your server IP |
| A | `www` | your server IP |

Do the same for `admin.yourdomain.com` (Name = `admin`). DNS can take up to an hour.

## 2. Install the software

Log into the server (`ssh root@YOUR_IP`) and run:

```bash
apt update && apt install -y unzip sqlite3 debian-keyring debian-archive-keyring apt-transport-https curl
# Caddy (web server with automatic HTTPS)
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
# App user + Bun
useradd -m -s /bin/bash storefront
su - storefront -c 'curl -fsSL https://bun.sh/install | bash'
```

## 3. Upload the project

From your computer, pack the project **without** the private folders (`passwords` holds logins in plain text, `data` is the laptop's database) and send it. In PowerShell, from the folder that contains `website for sell`:

```bash
tar -czf site.tgz --exclude=passwords --exclude=data --exclude=uploads --exclude=node_modules --exclude=.git --exclude=owner-login.txt --exclude=staff-login.txt --exclude=demo-login.txt --exclude=operator-login.txt --exclude=.env -C "website for sell" .
scp site.tgz root@YOUR_IP:/root/
```

On the server: `mkdir -p /opt/storefront && tar -xzf /root/site.tgz -C /opt/storefront`. (Stores themselves move with **Download the whole store** / **Upload a store**, see below.)

Then on the server:

```bash
cd /opt/storefront
mkdir -p data uploads
cp .env.example .env
nano .env        # set APP_SECRET, OPERATOR_HOST, ACME_EMAIL, SERVER_IP (and STORE_FILES_DIR if you want store folders on the server)
chown -R storefront:storefront /opt/storefront
su - storefront -c 'cd /opt/storefront && ~/.bun/bin/bun install --production'
```

## 4. Start it

```bash
cp deploy/storefront.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now storefront
cp deploy/Caddyfile /etc/caddy/Caddyfile
# Caddy reads OPERATOR_HOST and ACME_EMAIL from its environment:
mkdir -p /etc/systemd/system/caddy.service.d
printf "[Service]\nEnvironmentFile=/opt/storefront/.env\n" > /etc/systemd/system/caddy.service.d/env.conf
systemctl daemon-reload && systemctl restart caddy
```

## 5. Create your operator login

```bash
su - storefront -c 'cd /opt/storefront && ~/.bun/bin/bun src/seed/operator.ts you@yourdomain.com "a-long-strong-password"'
```

Open `https://admin.yourdomain.com/login`. From there you create stores (see `ADD-A-STORE.md`).

## 6. Backups

```bash
chmod +x deploy/backup.sh
crontab -e
# add this line:
30 3 * * * /opt/storefront/deploy/backup.sh
```

Copy `/var/backups/storefront` somewhere off the server now and then (or turn on your VPS provider's snapshot backups).

## Store folders on the server

On your laptop each store gets a folder in `passwords\<store>` with its links, logins and a store file. On a server this is off unless you set `STORE_FILES_DIR` in `.env` (for example `/opt/storefront/store-files`), because that folder holds passwords as plain text. If you set it, keep it out of any public folder and include it in your backups.

## Moving stores between servers

In the operator panel, open a store → **Domains and copies** → **Download the whole store**. On the other server's operator panel, use **Upload a store**. The file holds everything (products, photos, orders, messages, logins, domains, settings). Then change the domain's A record to the new server and pause the store on the old one. Uploads up to 2 GB are accepted on that page only; the server briefly needs about as much free memory as the file size.

## Updating the code

```bash
cd /opt/storefront && git pull   # or upload the new files
systemctl restart storefront
```

## If something goes wrong

- `systemctl status storefront` and `journalctl -u storefront -n 50` show app errors.
- `journalctl -u caddy -n 50` shows HTTPS or domain errors. "domain not allowed" means the domain isn't added to a store in the operator panel yet.
- A new domain only gets HTTPS after its DNS points to the server and it's saved on the store.
