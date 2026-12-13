#!/usr/bin/env bash
# Pull the latest code, rebuild, restart. Run from inside the repo: bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci
npm run build
sudo /usr/local/bin/yt-dlp -U >/dev/null 2>&1 || true   # Instagram changes often; keep yt-dlp fresh
sudo systemctl restart commonplace
echo "Updated and restarted."
