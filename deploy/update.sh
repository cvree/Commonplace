#!/usr/bin/env bash
# Pull the latest code, rebuild, restart. Run from inside the repo: bash deploy/update.sh
# You only need this once now: it also switches on automatic updates (deploy/install-timer.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>.deploy.lock; flock 9   # wait if an automatic update is running
git pull --ff-only
npm ci
dpkg -s fonts-dejavu-core >/dev/null 2>&1 || sudo apt-get install -y -qq fonts-dejavu-core >/dev/null   # fallback only: the printout and charts use the fonts in assets/fonts
npm run build
sudo /usr/local/bin/yt-dlp -U >/dev/null 2>&1 || true   # Instagram changes often; keep yt-dlp fresh
sudo systemctl restart dodo
printf '{"checkedAt":%s,"result":"ok"}\n' "$(date +%s)" > .deploy-status.json
bash deploy/install-timer.sh   # from now on, merges go live by themselves
echo "Updated and restarted."
