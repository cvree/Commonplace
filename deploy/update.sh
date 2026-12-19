#!/usr/bin/env bash
# Pull the latest code, rebuild, restart. Run from inside the repo: bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci
dpkg -s fonts-dejavu-core >/dev/null 2>&1 || sudo apt-get install -y -qq fonts-dejavu-core >/dev/null   # fallback only: the printout and charts use the fonts in assets/fonts
npm run build
sudo /usr/local/bin/yt-dlp -U >/dev/null 2>&1 || true   # Instagram changes often; keep yt-dlp fresh
sudo systemctl restart dodo
echo "Updated and restarted."
