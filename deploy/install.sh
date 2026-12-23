#!/usr/bin/env bash
# One-time setup on a fresh Debian/Ubuntu server (e.g. Google Cloud's free e2-micro).
# Run from inside the cloned repo:  bash deploy/install.sh
set -euo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"

echo "== Adding 1 GB of swap (the free server only has 1 GB of memory)"
if ! sudo swapon --show | grep -q /swapfile; then
  sudo fallocate -l 1G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "== Installing Node.js 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "== Installing a fallback font (the printout ships its own in assets/fonts)"
sudo apt-get install -y -qq fonts-dejavu-core >/dev/null

echo "== Installing yt-dlp (for Instagram/TikTok reels)"
sudo curl -fsSL -o /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux
sudo chmod +x /usr/local/bin/yt-dlp

echo "== Building Dodo"
npm ci
npm run build

if [ ! -f .env ]; then
  cp .env.example .env
  sed -i 's|^YT_DLP_PATH=.*|YT_DLP_PATH=/usr/local/bin/yt-dlp|' .env
  chmod 600 .env
fi

echo "== Making it start on boot and restart if it crashes"
sudo tee /etc/systemd/system/dodo.service >/dev/null <<UNIT
[Unit]
Description=Dodo Discord bot
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$APP_DIR
ExecStart=$(command -v node) --env-file=.env --disable-warning=ExperimentalWarning dist/index.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable dodo >/dev/null
bash deploy/install-timer.sh

echo
echo "Almost done:"
echo "  1. nano .env        (paste DISCORD_TOKEN and GEMINI_API_KEY, set TIMEZONE)"
echo "  2. sudo systemctl start dodo"
echo "  3. journalctl -u dodo -f     (watch it work; Ctrl+C to stop watching)"
