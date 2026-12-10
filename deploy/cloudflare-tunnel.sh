#!/usr/bin/env bash
# Connects this server to Cloudflare through a Cloudflare Tunnel (run by install.sh when you pick "cloudflare",
# or by hand:  sudo bash /opt/storefront/deploy/cloudflare-tunnel.sh).
#
# Before running it, in the Cloudflare dashboard: Zero Trust -> Networks -> Tunnels -> Create a tunnel ->
# Cloudflared -> give it a name -> copy the token from the install command (the long text after "--token").
# The token is a password for your tunnel: paste it only here, never in a chat, a file in GitHub or a message.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run as root: sudo bash $0"; exit 1; }

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "==> Installing cloudflared (Cloudflare's official package)"
  mkdir -p --mode=0755 /usr/share/keyrings
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
  echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -y && apt-get install -y cloudflared
fi

if systemctl is-active --quiet cloudflared 2>/dev/null; then
  echo "==> The Cloudflare tunnel is already running on this server. Nothing to do."
  exit 0
fi

TOKEN=${CLOUDFLARE_TUNNEL_TOKEN:-}
if [ -z "$TOKEN" ] && [ -t 0 ]; then
  read -r -s -p "Paste your Cloudflare tunnel token (it won't show): " TOKEN; echo
fi
[ -n "$TOKEN" ] || { echo "No tunnel token given. Run again with the token, or set CLOUDFLARE_TUNNEL_TOKEN."; exit 1; }
# passed as an argument, never written to a file we manage; cloudflared keeps it in its own service settings
cloudflared service install "$TOKEN" >/dev/null
systemctl enable --now cloudflared
sleep 3
systemctl is-active --quiet cloudflared && echo "==> Connected to Cloudflare." || { echo "!! cloudflared didn't start. See: journalctl -u cloudflared -n 50"; exit 1; }
