#!/usr/bin/env bash
# Sets up (or refreshes) the timer that checks GitHub every 5 minutes and deploys new merges by itself.
# update.sh and install.sh run this for you; it's safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"
RUN_AS="$(stat -c %U "$APP_DIR")"   # the person who owns the code folder, so files keep their owner

sudo tee /etc/systemd/system/dodo-update.service >/dev/null <<UNIT
[Unit]
Description=Deploy the newest Dodo from GitHub, if there is one
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=$RUN_AS
WorkingDirectory=$APP_DIR
ExecStart=/bin/bash $APP_DIR/deploy/auto-update.sh
UNIT

sudo tee /etc/systemd/system/dodo-update.timer >/dev/null <<UNIT
[Unit]
Description=Check for a new Dodo every 5 minutes

[Timer]
OnBootSec=3min
OnUnitActiveSec=5min
RandomizedDelaySec=30

[Install]
WantedBy=timers.target
UNIT

# The timer restarts Dodo without anyone typing a password: allow exactly that, nothing else.
RULE="$RUN_AS ALL=(root) NOPASSWD: $(command -v systemctl) restart dodo"
echo "$RULE" | sudo tee /etc/sudoers.d/dodo-update >/dev/null
sudo chmod 440 /etc/sudoers.d/dodo-update
sudo visudo -cqf /etc/sudoers.d/dodo-update || { sudo rm -f /etc/sudoers.d/dodo-update; echo "Couldn't add the restart permission."; exit 1; }

sudo systemctl daemon-reload
sudo systemctl enable --now dodo-update.timer >/dev/null 2>&1
echo "Automatic updates are on: I check GitHub every 5 minutes. (Turn off: sudo systemctl disable --now dodo-update.timer)"
