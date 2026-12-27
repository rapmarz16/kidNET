#!/usr/bin/env bash
# Hands off /boot/firmware/KIDNET_RESET_PIN to the unprivileged kidnet-server process.
set -euo pipefail

BOOT_FLAG=/boot/firmware/KIDNET_RESET_PIN
STATE_DIR=/var/lib/kidnet
TRIGGER_FILE="$STATE_DIR/reset-pin.trigger"

if [[ ! -f "$BOOT_FLAG" || -L "$BOOT_FLAG" ]]; then
  exit 0
fi

install -d -m 0750 -o kidnet -g kidnet "$STATE_DIR"
tmp="$(mktemp "$STATE_DIR/.reset-pin.trigger.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
chown kidnet:kidnet "$tmp"
chmod 0600 "$tmp"

if ! rm -- "$BOOT_FLAG"; then
  printf 'ERROR: Could not remove %s; skipping passcode reset\n' "$BOOT_FLAG" >&2
  exit 0
fi

mv -f "$tmp" "$TRIGGER_FILE"
trap - EXIT
