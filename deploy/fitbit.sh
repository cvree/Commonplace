#!/usr/bin/env bash
# Turn on Fitbit sync: asks for the Google client ID and secret, saves them in .env, restarts Dodo.
# Run from inside the repo: bash deploy/fitbit.sh   (see docs/fitbit.md for where the two keys come from)
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "No .env here. Run deploy/install.sh first."; exit 1; }

echo "Paste the Client ID (it ends in .apps.googleusercontent.com), then press Enter:"
read -r id
id="$(printf '%s' "$id" | tr -d '[:space:]')"
case "$id" in
  *.apps.googleusercontent.com) ;;
  *) echo "That doesn't end in .apps.googleusercontent.com. Copy the Client ID again and rerun: bash deploy/fitbit.sh"; exit 1 ;;
esac

echo "Paste the Client secret (it often starts with GOCSPX-). It stays hidden as you paste. Press Enter:"
read -rs secret
echo
secret="$(printf '%s' "$secret" | tr -d '[:space:]')"
[ ${#secret} -ge 10 ] || { echo "That secret looks too short. Copy it again and rerun: bash deploy/fitbit.sh"; exit 1; }

# Replace any old lines (no sed, so characters in the secret can't break anything).
grep -v -e '^GOOGLE_HEALTH_CLIENT_ID=' -e '^GOOGLE_HEALTH_CLIENT_SECRET=' .env > .env.new || true
printf 'GOOGLE_HEALTH_CLIENT_ID=%s\nGOOGLE_HEALTH_CLIENT_SECRET=%s\n' "$id" "$secret" >> .env.new
chmod 600 .env.new
mv .env.new .env

sudo systemctl restart dodo
sleep 3
if systemctl is-active --quiet dodo; then
  echo "Fitbit sync is on and Dodo restarted."
  echo "Next: in Discord, run /roles, then tap ⌚ Fitbit sync in the welcome channel and follow the DM."
else
  echo "Dodo didn't come back up. Last lines of its log:"
  sudo journalctl -u dodo -n 20 --no-pager
fi
