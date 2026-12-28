#!/usr/bin/env bash
# Unmounts a USB drive so that it can be pulled out: eject-usb.sh <device name>
# kidnet-server runs this without root rights; templates/polkit/50-kidnet.rules allows this one step.
set -euo pipefail
export LC_ALL=C

DEVICE_REGEX='^sd[a-z]{1,2}[0-9]{0,3}$'

if (($# != 1)) || [[ ! "$1" =~ $DEVICE_REGEX ]]; then
  printf 'ERROR: Expected one USB device name, e.g. sda1\n' >&2
  exit 1
fi

systemctl --no-ask-password stop "kidnet-usb-mount@$1.service"

if mountpoint -q "/run/kidnet/usb/$1"; then
  printf 'ERROR: %s is still mounted\n' "$1" >&2
  exit 1
fi
