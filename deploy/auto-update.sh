#!/usr/bin/env bash
# Runs every few minutes from the dodo-update timer (set up by deploy/update.sh).
# If main has something new: pull, install, build, restart, and check Dodo stays up.
# If any of that fails, put the previous version back so Dodo keeps running.
# It writes what happened to .deploy-status.json, which /status and Dodo's DMs read.
set -uo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"
STATUS="$APP_DIR/.deploy-status.json"

# One run at a time (a slow build can outlast the 5-minute timer).
exec 9>"$APP_DIR/.deploy.lock"
flock -n 9 || exit 0

now() { date +%s; }
write_status() { # result [failedSha reason]
  local tmp="$STATUS.tmp"
  if [ "$1" = "failed" ]; then
    printf '{"checkedAt":%s,"result":"failed","failedSha":"%s","reason":"%s","failedAt":%s}\n' "$(now)" "$2" "$3" "$(now)" >"$tmp"
  else
    # Keep an earlier failure on record until a newer version goes live.
    if [ -f "$STATUS" ] && grep -q '"result":"failed"' "$STATUS" && [ "${2:-}" != "cleared" ]; then
      sed "s/\"checkedAt\":[0-9]*/\"checkedAt\":$(now)/" "$STATUS" >"$tmp"
    else
      printf '{"checkedAt":%s,"result":"ok"}\n' "$(now)" >"$tmp"
    fi
  fi
  mv "$tmp" "$STATUS"
}

if ! git fetch -q origin main; then
  echo "Couldn't reach GitHub; will try again next time."
  exit 0 # don't touch the status: /status shows the check going stale if this keeps happening
fi

OLD="$(git rev-parse HEAD)"
NEW="$(git rev-parse origin/main)"
NEW_SHORT="$(git rev-parse --short origin/main)"

if [ "$OLD" = "$NEW" ]; then
  write_status ok
  exit 0
fi

# Already tried this exact version and it failed: wait for the next one.
if [ -f "$STATUS" ] && grep -q "\"failedSha\":\"$NEW_SHORT\"" "$STATUS"; then
  write_status ok
  exit 0
fi

# Only fast-forward. If the server's copy was changed by hand, leave it alone and say so.
if ! git merge-base --is-ancestor "$OLD" "$NEW"; then
  write_status failed "$NEW_SHORT" "couldn't be pulled because the server's copy of the code was changed by hand"
  exit 1
fi

echo "Updating $(git rev-parse --short "$OLD") -> $NEW_SHORT"
mainpid() { systemctl show dodo -p MainPID --value 2>/dev/null || echo 0; }

rollback() { # reason
  echo "Update failed ($1). Going back to $(git rev-parse --short "$OLD")."
  git reset -q --hard "$OLD"
  npm ci --no-audit --no-fund >/dev/null 2>&1
  npm run build >/dev/null 2>&1
  write_status failed "$NEW_SHORT" "$1"
  sudo -n systemctl restart dodo
  exit 1
}

git merge -q --ff-only "$NEW" || rollback "couldn't be pulled"
if ! git diff --quiet "$OLD" "$NEW" -- package-lock.json || [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund >/dev/null 2>&1 || rollback "couldn't install its packages"
fi
npm run build >/dev/null 2>&1 || rollback "didn't build (a code error)"

# Write the status before restarting, so the new Dodo reads a clean slate when it starts.
write_status ok cleared
sudo -n systemctl restart dodo || rollback "couldn't be restarted"

# Give it a minute. If it crashed (systemd restarts it with a new process id), the new version is broken.
sleep 5
PID="$(mainpid)"
sleep 55
if ! systemctl is-active -q dodo || [ "$PID" = "0" ] || [ "$(mainpid)" != "$PID" ]; then
  rollback "kept crashing on startup"
fi

sudo -n /usr/local/bin/yt-dlp -U >/dev/null 2>&1 || true # Instagram changes often; keep yt-dlp fresh
echo "Updated to $NEW_SHORT."
