# Going online with Cloudflare + GitHub + your own domains

## Why not Cloudflare Pages

Cloudflare Pages is for websites whose pages are fixed files, plus small helper functions. This platform is a
live program: it keeps every shop's products, orders and customers in a database file, saves the photos owners
upload, makes picture sizes, and remembers who is logged in. Pages can't keep a database file or saved photos, and
its functions can't run this program, so the shops would load but nothing could be saved.

Moving the whole platform onto Cloudflare's own storage (D1, R2, Workers) would mean rewriting most of it.
Instead, the program runs on one small rented server and Cloudflare sits in front of it. You still get everything
you wanted from Cloudflare:

| You wanted | How you get it |
|---|---|
| Cloudflare | Cloudflare Tunnel connects the server to Cloudflare. Cloudflare gives the padlock (HTTPS), speed and attack protection. The server opens no web ports. |
| GitHub | The server installs from your GitHub repository and updates from it with one command, or automatically on every push. |
| Custom domains | Your login page (e.g. `panel.yourname.com`) and every shop's own domain go through the same tunnel. |
| Claude Code | Change the code with Claude Code, push to GitHub, and the server picks it up. |

**Cost:** a server with 2 GB of memory is about $5–7 a month (Hetzner, DigitalOcean, Vultr, Contabo…). Cloudflare
and Cloudflare Tunnel are free. Each domain costs what your domain company charges.

---

## One-time setup (about 30 minutes)

### 1. Put your domain on Cloudflare
1. Make a free account at dash.cloudflare.com → **Add a domain** → type your domain → **Free** plan.
2. Cloudflare shows two nameservers. At the company where you bought the domain, replace its nameservers with
   these two. It can take a few minutes to a few hours.

### 2. Create the tunnel
1. In Cloudflare: **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared**.
2. Name it, for example `shops`.
3. On the next screen Cloudflare shows an install command with a long **token** after `--token`. Copy only the
   token. It's a password for your tunnel: keep it private, don't put it in GitHub or a chat.
4. Leave that page open; you'll add the addresses (step 5) after the server is ready.

### 3. Rent a server
Ubuntu 24.04, 2 GB memory, any company. You'll get an IP address and a root password or SSH key.

### 4. Install from GitHub
Connect to the server (`ssh root@YOUR_SERVER_IP`) and run:

```bash
apt-get update && apt-get install -y git
git clone https://github.com/zeidannizar6-lgtm/my-first-hakunamatata /opt/storefront
sudo bash /opt/storefront/deploy/install.sh
```

Answer the questions:
- **How will visitors reach this server?** → `cloudflare`
- **Address of your panel** → e.g. `panel.yourname.com` (this becomes the one login page for everyone)
- **Your email**
- **Paste your Cloudflare tunnel token** → paste the token from step 2 (it won't show while you paste)
- **Your operator login password** (12+ characters)
- **Load the shops from the stores folder?** → `yes` to start with Al Hafiri
- **Firewall** → `yes` (only SSH stays open; the tunnel needs no open ports)

Shop owner logins are saved in `/root/shop-logins.txt` (`cat /root/shop-logins.txt`).

### 5. Tell the tunnel which addresses to serve
Back in Cloudflare → your tunnel → **Public hostnames** → **Add a public hostname**, once per address:

| Subdomain | Domain | Service type | URL |
|---|---|---|---|
| `panel` | `yourname.com` | HTTP | `localhost:3000` |

Open `https://panel.yourname.com/login` and log in. That's your operator panel.

---

## Adding a shop's own domain (e.g. `alhafiri.com`)

1. **Cloudflare:** Add a domain → `alhafiri.com` → Free plan, then change its nameservers at the domain company
   to Cloudflare's (same as step 1). If the shop owner bought the domain, they can do this part, or give you access.
2. **Tunnel:** Public hostnames → add `alhafiri.com` → HTTP → `localhost:3000`, and again for `www.alhafiri.com`.
3. **Your panel:** open the shop → **Domains and copies** → add `alhafiri.com` and `www.alhafiri.com`.
   **Check domains** then shows "Points to Cloudflare" when it's right.
4. Send the owner the login page address (`https://panel.yourname.com/login`) and their password. They can also
   log in at `https://alhafiri.com/admin`.

No domain yet? A shop can start on a free sub-address of yours: add `alhafiri.yourname.com` as a public hostname
and as the shop's domain.

---

## Updating the shops

After you (or Claude Code) push changes to GitHub:

```bash
sudo bash /opt/storefront/deploy/update-from-github.sh
```

It backs up first, takes the newest version, restarts, checks the shops answer, and goes back to the old version
by itself if the new one doesn't start. Shop data (database, photos, logins, settings) is never in GitHub, so an
update never touches it.

**Automatic updates (optional):** in GitHub → your repository → Settings → Secrets and variables → Actions, add
`DEPLOY_HOST` (the server IP), `DEPLOY_USER` (`root`) and `DEPLOY_SSH_KEY` (a private SSH key allowed on the
server). From then on, every push to `main` updates the server (see `.github/workflows/deploy.yml`).

## Good to know

- **Backups** run every night at 03:30 into `/var/backups/storefront` (14 days kept). Copy them off the server
  now and then.
- **Status:** `systemctl status storefront cloudflared`. **Logs:** `journalctl -u storefront -n 50`.
- **Your repository is public.** Never put real passwords, tunnel tokens or the `.env` file in it. The project's
  `.gitignore` already keeps logins, the database and uploaded photos out.
- Prefer not to use Cloudflare? Run the same install and answer `caddy`; the server then gets its own padlocks and
  domains point straight to its IP (see `GO-LIVE.md`).
