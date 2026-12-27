#!/usr/bin/env bash
# Hands off /boot/firmware/KIDNET_RESET_PIN or /boot/KIDNET_RESET_PIN to kidnet-server.
set -euo pipefail

BOOT_FLAGS=(/boot/firmware/KIDNET_RESET_PIN /boot/KIDNET_RESET_PIN)
STATE_DIR=/var/lib/kidnet
TRIGGER_FILE="$STATE_DIR/reset-pin.trigger"

FOUND=()
for flag in "${BOOT_FLAGS[@]}"; do
  if [[ -f "$flag" && ! -L "$flag" ]]; then
    FOUND+=("$flag")
  fi
done

if ((${#FOUND[@]} == 0)); then
  exit 0
fi

install -d -m 0750 -o kidnet -g kidnet "$STATE_DIR"
tmp="$(mktemp "$STATE_DIR/.reset-pin.trigger.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
chown kidnet:kidnet "$tmp"
chmod 0600 "$tmp"

removed=0
for flag in "${FOUND[@]}"; do
  if rm -- "$flag"; then
    removed=1
  else
    printf 'ERROR: Could not remove %s; skipping passcode reset for that flag\n' "$flag" >&2
  fi
done

if ((!removed)); then
  exit 0
fi

mv -f "$tmp" "$TRIGGER_FILE"
trap - EXIT
