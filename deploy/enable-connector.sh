#!/usr/bin/env bash
# Turn on the connector so the Gemini app (or Claude) can use Commonplace.
# Gives the server a free HTTPS address (<your-ip>.sslip.io) using Caddy.
# Before running: in Google Cloud, edit the VM and tick "Allow HTTP traffic" and "Allow HTTPS traffic".
# Run from inside the repo:  bash deploy/enable-connector.sh YOUR_DISCORD_USER_ID
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER_ID="${1:-}"
if [ -z "$OWNER_ID" ]; then
  echo "Usage: bash deploy/enable-connector.sh YOUR_DISCORD_USER_ID"
  echo "(Discord: Settings -> Advanced -> Developer Mode on; then right-click your name -> Copy User ID)"
  exit 1
fi

IP="$(curl -fsS -H 'Metadata-Flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip 2>/dev/null || curl -fsS https://api.ipify.org)"
HOST="${IP//./-}.sslip.io"

echo "== Installing Caddy (adds HTTPS automatically)"
if ! command -v caddy >/dev/null; then
  sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y caddy
fi

sudo tee /etc/caddy/Caddyfile >/dev/null <<CADDY
$HOST {
  reverse_proxy 127.0.0.1:8787
}
CADDY
sudo systemctl reload caddy || sudo systemctl restart caddy

echo "== Saving connector settings"
SECRET="$(openssl rand -hex 24)"
set_env() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
set_env CONNECTOR_SECRET "$SECRET"
set_env CONNECTOR_PORT 8787
set_env CONNECTOR_OWNER_DISCORD_ID "$OWNER_ID"
sudo systemctl restart commonplace

echo
echo "Your connector address (keep it private; anyone with it can read your saved stuff):"
echo
echo "   https://$HOST/mcp/$SECRET"
echo
echo "Gemini: gemini.google.com -> Settings -> Connected apps -> add a custom app -> paste the address."
echo "Claude: claude.ai -> Settings -> Connectors -> Add custom connector -> paste the address."
