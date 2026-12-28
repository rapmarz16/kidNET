#!/usr/bin/env bash
# Mounts or unmounts one USB partition for kidnet-server, strictly read-only.
# Run as root by kidnet-usb-mount@.service: usb-watcher.sh mount|unmount <device name>
set -euo pipefail
export LC_ALL=C
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

RUN_DIR=/run/kidnet
USB_ROOT=$RUN_DIR/usb
DEVICE_REGEX='^sd[a-z]{1,2}[0-9]{0,3}$'
MOUNT_OPTIONS=ro,noexec,nosuid,nodev

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

if (($# != 2)) || [[ "$1" != mount && "$1" != unmount ]] || [[ ! "$2" =~ $DEVICE_REGEX ]]; then
  die 'Usage: usb-watcher.sh mount|unmount <device name, e.g. sda1>'
fi
ACTION="$1"
DEVICE="/dev/$2"
TARGET="$USB_ROOT/$2"

# True when KidNet itself runs from this disk, for example a USB SSD with the packs on it.
is_system_disk() {
  local disk mounted
  disk="$(lsblk -ndo PKNAME "$DEVICE")"
  while IFS= read -r mounted; do
    if [[ -n "$mounted" && "$mounted" != "$USB_ROOT"/* ]]; then return 0; fi
  done < <(lsblk -nro MOUNTPOINT "/dev/${disk:-${DEVICE#/dev/}}")
  findmnt --fstab --evaluate --noheadings --source "$DEVICE" >/dev/null
}

mount_drive() {
  local fstype options="$MOUNT_OPTIONS"
  [[ -b "$DEVICE" ]] || die "$DEVICE is not a block device"
  if is_system_disk; then
    echo "$DEVICE belongs to this system; leaving it alone."
    return
  fi
  fstype="$(blkid -p -o value -s TYPE "$DEVICE")"
  case "$fstype" in
    vfat) options+=,utf8=1,uid=0,gid=kidnet,umask=0027 ;;
    exfat) options+=,uid=0,gid=kidnet,umask=0027 ;;
    # Without noload, even a read-only mount replays the journal and so writes to the drive.
    ext4) options+=,noload ;;
    *) die "Unsupported file system on $DEVICE: ${fstype:-unknown}" ;;
  esac
  [[ -d "$RUN_DIR" && ! -L "$RUN_DIR" && ! -L "$USB_ROOT" && ! -L "$TARGET" ]] ||
    die "$USB_ROOT is not a plain directory"
  install -d -m 0750 -o root -g kidnet "$USB_ROOT" "$TARGET"
  if mountpoint -q "$TARGET"; then return; fi
  if ! mount -t "$fstype" -o "$options" -- "$DEVICE" "$TARGET"; then
    rmdir -- "$TARGET"
    die "Could not mount $DEVICE"
  fi
  echo "Mounted $DEVICE ($fstype) on $TARGET"
}

unmount_drive() {
  if mountpoint -q "$TARGET"; then
    # Nothing is ever written to the drive, so detaching a busy mount cannot lose data.
    umount -- "$TARGET" || umount --lazy -- "$TARGET"
  fi
  if [[ -d "$TARGET" && ! -L "$TARGET" ]]; then rmdir -- "$TARGET"; fi
}

case "$ACTION" in
  mount) mount_drive ;;
  unmount) unmount_drive ;;
esac
