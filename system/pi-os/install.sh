#!/usr/bin/env bash
# Provisions a Raspberry Pi 4/5 running 64-bit Raspberry Pi OS as a KidNet appliance.
# Safe to run again. See README.md in this directory.
set -euo pipefail
umask 022
export LC_ALL=C

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
TEMPLATE_DIR="$SCRIPT_DIR/templates"

NODE_MIN=22.13.0
NODE_VERSION=22.24.0
NODE_SHA256=c43161714546e5d65752727747aa2cec49248b03429bc26d406a8c1b097cee85 # linux-arm64.tar.gz

PACKAGES=(
  nginx hostapd dnsmasq nftables kiwix-tools fake-hwclock rfkill wireless-regdb iw sqlite3
  ca-certificates curl
)
UNITS=(
  nftables.service kidnet-wlan0.service hostapd.service dnsmasq.service nginx.service
  kidnet-server.service kiwix-serve.service
)
APP_SOURCES=(package.json package-lock.json tsconfig.base.json apps packages tools system)

HOSTAPD_CONF=/etc/hostapd/hostapd.conf
INSTALL_ENV=/etc/kidnet/install.env
# template (relative to templates/) | destination | mode
FILES=(
  "NetworkManager/kidnet-unmanaged.conf|/etc/NetworkManager/conf.d/kidnet-unmanaged.conf|0644"
  "sysctl/99-kidnet-airgap.conf|/etc/sysctl.d/99-kidnet-airgap.conf|0644"
  "nftables/kidnet.nft.tmpl|/etc/nftables.conf|0755"
  "hostapd/hostapd.conf.tmpl|/etc/hostapd/hostapd.conf|0600"
  "dnsmasq/default|/etc/default/dnsmasq|0644"
  "dnsmasq/kidnet.conf|/etc/dnsmasq.d/kidnet.conf|0644"
  "kidnet/install.env.tmpl|/etc/kidnet/install.env|0640"
  "nginx/kidnet.conf|/etc/nginx/sites-available/kidnet|0644"
  "systemd/kidnet-wlan0.service|/etc/systemd/system/kidnet-wlan0.service|0644"
  "systemd/hostapd-kidnet.conf|/etc/systemd/system/hostapd.service.d/kidnet.conf|0644"
  "systemd/dnsmasq-kidnet.conf|/etc/systemd/system/dnsmasq.service.d/kidnet.conf|0644"
  "systemd/nginx-kidnet.conf|/etc/systemd/system/nginx.service.d/kidnet.conf|0644"
  "systemd/kidnet-server.service|/etc/systemd/system/kidnet-server.service|0644"
  "systemd/kiwix-serve.service|/etc/systemd/system/kiwix-serve.service|0644"
  "systemd/tmpfiles-kidnet.conf|/etc/tmpfiles.d/kidnet.conf|0644"
  "systemd/journald-kidnet.conf|/etc/systemd/journald.conf.d/kidnet.conf|0644"
)

STAGE_DIR=''
DRY_RUN=0
RESET_WIFI=0
WORK_DIR=''

usage() {
  cat <<'USAGE'
Usage: sudo bash install.sh [--dry-run] [--reset-wifi] [--stage-dir <dir>]

  --stage-dir <dir>  Render every config and script into <dir> and change nothing else. No root needed.
  --dry-run          Print what would be done without doing it. No root needed.
  --reset-wifi       Replace the existing hostapd.conf with a new network name and password.
  -h, --help         Show this help.

Environment:
  KIDNET_WIFI_COUNTRY   Two-letter Wi-Fi regulatory country (default: US)
  KIDNET_WIFI_BAND      2.4 (default) or 5
  KIDNET_SETUP_SSID     Network name (default: KidNet-Setup-XXXX)
  KIDNET_SETUP_PSK      Wi-Fi password, 8-63 printable ASCII characters (default: random)
  KIDNET_ALLOW_ETH_SSH  1 allows SSH in from eth0 (default: 0). Saved in /etc/kidnet/install.env across re-runs.
USAGE
}

log() { printf '==> %s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }
die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

# Runs a command that changes the system, or only prints it under --dry-run.
run() {
  if ((DRY_RUN)); then
    printf '[dry-run]'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

cleanup() {
  if [[ -n "$WORK_DIR" ]]; then rm -rf "$WORK_DIR"; fi
}
trap cleanup EXIT

parse_args() {
  while (($#)); do
    case "$1" in
      --stage-dir)
        [[ -n "${2:-}" ]] || die '--stage-dir needs a directory'
        STAGE_DIR="$2"
        shift
        ;;
      --dry-run) DRY_RUN=1 ;;
      --reset-wifi) RESET_WIFI=1 ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        usage >&2
        die "Unknown option: $1"
        ;;
    esac
    shift
  done
  if [[ -n "$STAGE_DIR" ]]; then
    ((DRY_RUN)) || mkdir -p "$STAGE_DIR"
    if [[ -d "$STAGE_DIR" ]]; then STAGE_DIR="$(cd "$STAGE_DIR" && pwd)"; fi
    [[ "$STAGE_DIR" != / ]] || die '--stage-dir must not be /'
  fi
}

read_settings() {
  local install_env="$STAGE_DIR$INSTALL_ENV" saved_ssh=''
  WIFI_COUNTRY="${KIDNET_WIFI_COUNTRY:-US}"
  WIFI_BAND="${KIDNET_WIFI_BAND:-2.4}"
  SSID="${KIDNET_SETUP_SSID:-}"
  PSK="${KIDNET_SETUP_PSK:-}"

  if [[ -n "${KIDNET_ALLOW_ETH_SSH+x}" ]]; then
    ALLOW_ETH_SSH="$KIDNET_ALLOW_ETH_SSH"
  elif [[ -r "$install_env" ]]; then
    saved_ssh="$(sed -n 's/^KIDNET_ALLOW_ETH_SSH=//p' "$install_env" | tail -n 1 | tr -d "\"'")"
    if [[ -n "$saved_ssh" ]]; then
      [[ "$saved_ssh" == 0 || "$saved_ssh" == 1 ]] ||
        die "Invalid KIDNET_ALLOW_ETH_SSH in $install_env (expected 0 or 1)"
      ALLOW_ETH_SSH="$saved_ssh"
      if [[ "$ALLOW_ETH_SSH" == 1 ]]; then
        log "Keeping saved KIDNET_ALLOW_ETH_SSH=1 from $install_env; set KIDNET_ALLOW_ETH_SSH=0 to disable"
      else
        log "Keeping saved KIDNET_ALLOW_ETH_SSH=0 from $install_env; set KIDNET_ALLOW_ETH_SSH=1 to enable"
      fi
    else
      ALLOW_ETH_SSH=0
    fi
  else
    ALLOW_ETH_SSH=0
  fi

  [[ "$WIFI_COUNTRY" =~ ^[A-Z]{2}$ ]] || die 'KIDNET_WIFI_COUNTRY must be two capital letters, e.g. US'
  [[ "$WIFI_BAND" == 2.4 || "$WIFI_BAND" == 5 ]] || die 'KIDNET_WIFI_BAND must be 2.4 or 5'
  [[ "$ALLOW_ETH_SSH" == 0 || "$ALLOW_ETH_SSH" == 1 ]] || die 'KIDNET_ALLOW_ETH_SSH must be 0 or 1'
  # LC_ALL=C makes ${#SSID} count bytes, which is what the 32-byte limit is about.
  if ((${#SSID} > 32)) || [[ "$SSID" == *[[:cntrl:]]* ]]; then
    die 'KIDNET_SETUP_SSID must be at most 32 bytes with no control characters'
  fi
  if [[ -n "$PSK" && ! "$PSK" =~ ^[[:print:]]{8,63}$ ]]; then
    die 'KIDNET_SETUP_PSK must be 8 to 63 printable ASCII characters'
  fi
}

# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------

# Replaces each @KIDNET_NAME@ in a template with the environment variable of that name. Values are
# copied literally and never scanned again, so no character in an SSID or password is special.
render_template() {
  awk '
    {
      rest = $0
      out = ""
      while (match(rest, /@KIDNET_[A-Z_]+@/)) {
        name = substr(rest, RSTART + 1, RLENGTH - 2)
        if (!(name in ENVIRON)) {
          print "Unknown placeholder: " name > "/dev/stderr"
          exit 1
        }
        out = out substr(rest, 1, RSTART - 1) ENVIRON[name]
        rest = substr(rest, RSTART + RLENGTH)
      }
      print out rest
    }
  ' "$1"
}

random_from() { # <allowed characters> <length>
  local pool
  pool="$(head -c 4096 /dev/urandom | tr -dc "$1")"
  ((${#pool} >= $2)) || die 'Could not read enough random data'
  printf '%s' "${pool:0:$2}"
}

default_ssid() {
  local mac='' suffix
  if [[ -r /sys/class/net/wlan0/address ]]; then mac="$(</sys/class/net/wlan0/address)"; fi
  mac="${mac//:/}"
  suffix="${mac: -4}"
  suffix="${suffix^^}"
  [[ "$suffix" =~ ^[0-9A-F]{4}$ ]] || suffix="$(random_from '0-9A-F' 4)"
  printf 'KidNet-Setup-%s' "$suffix"
}

band_block() {
  if [[ "$WIFI_BAND" == 5 ]]; then
    printf '%s\n' 'hw_mode=a' 'channel=36' 'ieee80211n=1' 'ieee80211ac=1'
  else
    printf '%s\n' 'hw_mode=g' 'channel=6' 'ieee80211n=1'
  fi
}

eth_ssh_rule() {
  if [[ "$ALLOW_ETH_SSH" == 1 ]]; then
    printf '    iifname "eth0" tcp dport 22 accept'
  else
    printf '    # SSH from eth0 is off (KIDNET_ALLOW_ETH_SSH=0).'
  fi
}

# Renders every file under <root>. Keeps the hostapd.conf found under <existing root>, if any.
WIFI_CREATED=0
render_all() { # <root> <existing root>
  local root="$1" existing="$2$HOSTAPD_CONF" entry source dest mode target
  for entry in "${FILES[@]}"; do
    IFS='|' read -r source dest mode <<<"$entry"
    target="$root$dest"
    if [[ "$dest" == "$HOSTAPD_CONF" ]]; then
      if [[ -s "$existing" ]] && ((!RESET_WIFI)); then
        log "Keeping the Wi-Fi settings in $existing (use --reset-wifi to replace them)"
        grep -q '^ap_isolate=1' "$existing" ||
          warn "$existing does not set ap_isolate=1, so devices can reach each other"
        continue
      fi
      [[ -n "$SSID" ]] || SSID="$(default_ssid)"
      # Without 0/O, 1/l/I, because someone will type this on a tablet.
      [[ -n "$PSK" ]] || PSK="$(random_from 'A-HJ-NP-Za-km-z2-9' 16)"
      WIFI_CREATED=1
    fi
    mkdir -p "$(dirname "$target")"
    # The subshell keeps the password file private from the moment it is created.
    (
      umask 077
      KIDNET_SSID="$SSID" KIDNET_PSK="$PSK" KIDNET_WIFI_COUNTRY="$WIFI_COUNTRY" \
        KIDNET_BAND_BLOCK="$(band_block)" KIDNET_ETH_SSH_RULE="$(eth_ssh_rule)" \
        KIDNET_ALLOW_ETH_SSH="$ALLOW_ETH_SSH" \
        render_template "$TEMPLATE_DIR/$source" >"$target.new"
    )
    chmod "$mode" "$target.new"
    mv -f "$target.new" "$target"
  done
}

print_credentials() {
  if ((WIFI_CREATED)); then
    printf '\nKidNet Wi-Fi (write this down, it is not shown again)\n'
    printf '  Network:  %s\n  Password: %s\n\n' "$SSID" "$PSK"
  fi
}

stage() {
  local dir script
  if ((DRY_RUN)); then
    log "Would render these files under $STAGE_DIR:"
    printf '  %s\n' "${FILES[@]#*|}"
    return
  fi
  for dir in opt/kidnet/system/pi-os/scripts var/lib/kidnet etc/kidnet etc/nginx/sites-enabled \
    srv/kidnet/{packs,zims,creations}; do
    mkdir -p "$STAGE_DIR/$dir"
  done
  render_all "$STAGE_DIR" "$STAGE_DIR"
  ln -sfn ../sites-available/kidnet "$STAGE_DIR/etc/nginx/sites-enabled/kidnet"
  for script in install.sh verify-airgap.sh scripts/start-kiwix.sh \
    scripts/check-reset-pin.sh scripts/set-clock.sh; do
    install -m 0755 "$SCRIPT_DIR/$script" "$STAGE_DIR/opt/kidnet/system/pi-os/$script"
  done
  validate_configs "$STAGE_DIR"
  log "Staged in $STAGE_DIR. Nothing else was changed."
  print_credentials
}

# Checks what can be checked before anything is installed. nginx needs wlan0's address to exist, so
# it is tested in activate(). hostapd has no config test: its -t flag only adds log timestamps.
validate_configs() { # <root>
  if command -v dnsmasq >/dev/null; then
    dnsmasq --test --conf-file="$1/etc/dnsmasq.d/kidnet.conf" || die 'dnsmasq rejected its config'
  fi
  if ((EUID == 0)) && command -v nft >/dev/null; then
    nft -c -f "$1/etc/nftables.conf" || die 'nftables rejected its ruleset'
  fi
}

# ---------------------------------------------------------------------------
# Installing on a Raspberry Pi
# ---------------------------------------------------------------------------

preflight() {
  local problem problems=() model='' codename=''
  if [[ -r /proc/device-tree/model ]]; then model="$(tr -d '\0' </proc/device-tree/model)"; fi
  if [[ -r /etc/os-release ]]; then
    codename="$(sed -n 's/^VERSION_CODENAME=//p' /etc/os-release | tr -d "\"'")"
  fi

  ((EUID == 0)) || problems+=('Run this with sudo.')
  [[ "$(uname -m)" == aarch64 ]] || problems+=('A 64-bit Raspberry Pi OS is required.')
  [[ "$model" == 'Raspberry Pi'* ]] || problems+=('This is not a Raspberry Pi. Use --stage-dir to preview the files.')
  [[ "$codename" == bookworm || "$codename" == trixie ]] ||
    problems+=('Raspberry Pi OS Bookworm or Trixie is required.')
  [[ -e /sys/class/net/wlan0 ]] || problems+=('There is no wlan0 interface.')

  for problem in "${problems[@]}"; do warn "$problem"; done
  if ((${#problems[@]} && !DRY_RUN)); then die 'This system cannot be provisioned.'; fi
  [[ "$model" == 'Raspberry Pi '[45]* ]] || warn 'KidNet is designed for the Raspberry Pi 4 and 5.'
  [[ "$ALLOW_ETH_SSH" == 1 ]] ||
    warn 'SSH will be blocked on every interface. Set KIDNET_ALLOW_ETH_SSH=1 to keep it on eth0.'
}

install_packages() {
  local package missing=()
  for package in "${PACKAGES[@]}"; do
    dpkg-query -W -f='${Status}' "$package" 2>/dev/null | grep -q 'ok installed' || missing+=("$package")
  done
  if ((${#missing[@]} == 0)); then
    log 'All packages are installed'
    return
  fi
  log "Installing packages: ${missing[*]}"
  run apt-get update
  run env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}"
}

node_is_current() {
  local version
  version="$(node --version 2>/dev/null)" || return 1
  version="${version#v}"
  command -v npm >/dev/null &&
    [[ "$(printf '%s\n' "$NODE_MIN" "$version" | sort -V | head -n 1)" == "$NODE_MIN" ]]
}

install_node() {
  if node_is_current; then
    log "Node.js $(node --version) is installed"
    return
  fi
  local name="node-v$NODE_VERSION-linux-arm64" archive
  archive="${WORK_DIR:-/tmp}/$name.tar.gz"
  log "Installing Node.js $NODE_VERSION in /usr/local"
  run curl -fsSL --retry 3 -o "$archive" "https://nodejs.org/dist/v$NODE_VERSION/$name.tar.gz"
  if ((!DRY_RUN)); then
    echo "$NODE_SHA256  $archive" | sha256sum --check --quiet || die 'The Node.js download is corrupt'
  fi
  run tar -xzf "$archive" -C /usr/local --strip-components=1 --no-same-owner \
    "$name/bin" "$name/include" "$name/lib" "$name/share"
  hash -r
  ((DRY_RUN)) || node_is_current || die 'An older Node.js comes first in PATH; remove it and try again'
}

create_user_and_directories() {
  if ! getent group kidnet >/dev/null; then run groupadd --system kidnet; fi
  if ! getent passwd kidnet >/dev/null; then
    run useradd --system --gid kidnet --home-dir /var/lib/kidnet --no-create-home \
      --shell /usr/sbin/nologin kidnet
  fi
  run install -d -m 0755 /opt/kidnet /srv/kidnet
  run install -d -m 0750 -o root -g kidnet /etc/kidnet
  run install -d -m 0750 -o kidnet -g kidnet /var/lib/kidnet /srv/kidnet/zims /srv/kidnet/creations
  # nginx streams packs itself (X-Accel-Redirect). Setgid lets it read them without joining the
  # kidnet group, which would also expose the database.
  run install -d -m 2750 -o kidnet -g www-data /srv/kidnet/packs
}

source_hash() {
  (
    cd "$REPO_DIR"
    find "${APP_SOURCES[@]}" \
      \( -name node_modules -o -name dist -o -name .dev-data -o -name coverage \) -prune \
      -o -type f -print0 |
      sort -z | xargs -0 sha256sum | sha256sum | cut -d ' ' -f 1
  )
}

# Builds beside the running copy and swaps it in, so a failed build leaves the old one working.
deploy_app() {
  local hash build=/opt/kidnet.build old=/opt/kidnet.old
  if [[ "$REPO_DIR" == /opt/kidnet ]]; then
    log 'Running from /opt/kidnet, so the application is left as it is'
    [[ -f /opt/kidnet/apps/server/dist/index.js ]] ||
      die 'The application is not built. Run install.sh from a separate checkout.'
    return
  fi
  hash="$(source_hash)"
  if [[ -r /opt/kidnet/.source-sha256 && "$(</opt/kidnet/.source-sha256)" == "$hash" ]]; then
    log 'The application is up to date'
    return
  fi
  log 'Building the application (this takes a few minutes)'
  if ((DRY_RUN)); then
    echo "[dry-run] copy $REPO_DIR to $build, npm ci, npm run build, then replace /opt/kidnet"
    return
  fi
  rm -rf "$build" "$old"
  mkdir "$build"
  tar -C "$REPO_DIR" --exclude=node_modules --exclude=dist --exclude=.dev-data --exclude=coverage \
    -cf - "${APP_SOURCES[@]}" |
    tar -C "$build" -xf - --no-same-owner
  chmod -R u+rwX,go+rX,go-w "$build"
  chmod 0755 "$build"/system/pi-os/*.sh "$build"/system/pi-os/scripts/*.sh
  (
    cd "$build"
    npm ci --no-audit --no-fund
    npm run build
    npm prune --omit=dev --no-audit --no-fund
  )
  echo "$hash" >"$build/.source-sha256"
  mv /opt/kidnet "$old"
  mv "$build" /opt/kidnet
  rm -rf "$old"
}

install_configs() {
  local entry dest mode
  if ((DRY_RUN)); then
    for entry in "${FILES[@]}"; do
      IFS='|' read -r _ dest mode <<<"$entry"
      if [[ "$dest" == "$HOSTAPD_CONF" && -s "$HOSTAPD_CONF" ]] && ((!RESET_WIFI)); then
        echo "[dry-run] keep $dest"
      else
        echo "[dry-run] write $dest ($mode)"
      fi
    done
    return
  fi
  render_all "$WORK_DIR/root" ''
  validate_configs "$WORK_DIR/root"
  for entry in "${FILES[@]}"; do
    IFS='|' read -r _ dest mode <<<"$entry"
    [[ -f "$WORK_DIR/root$dest" ]] || continue # the kept hostapd.conf
    install -D -m "$mode" -o root -g root "$WORK_DIR/root$dest" "$dest"
  done
}

activate() {
  log 'Applying the firewall and starting services'
  run systemd-tmpfiles --create /etc/tmpfiles.d/kidnet.conf
  run sysctl --quiet -e --system
  if ((!DRY_RUN)) && [[ "$(</proc/sys/net/ipv4/ip_forward)" != 0 ]]; then
    die 'IP forwarding is still on. Remove net.ipv4.ip_forward from /etc/sysctl.conf or /etc/sysctl.d.'
  fi
  run systemctl daemon-reload
  run systemctl unmask hostapd.service
  run systemctl enable "${UNITS[@]}"
  run systemctl restart systemd-journald.service nftables.service
  # Downloads are finished, so it is safe to take wlan0 away from any home network here.
  # Disconnect first and wait, or NetworkManager could still be tidying up wlan0 after it gets its
  # new address. This fails harmlessly when wlan0 was not connected.
  if command -v nmcli >/dev/null; then
    run nmcli --wait 15 device disconnect wlan0 || true
  fi
  run systemctl reload NetworkManager.service
  run systemctl restart kidnet-wlan0.service

  run rm -f /etc/nginx/sites-enabled/default
  run ln -sfn /etc/nginx/sites-available/kidnet /etc/nginx/sites-enabled/kidnet
  run nginx -t

  run systemctl restart hostapd.service dnsmasq.service kidnet-server.service nginx.service \
    kiwix-serve.service
}

main() {
  parse_args "$@"
  read_settings
  if [[ -n "$STAGE_DIR" ]]; then
    stage
    return
  fi

  # The services run with this PATH, so look for node and npm in the same places.
  export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
  preflight
  ((DRY_RUN)) || WORK_DIR="$(mktemp -d)"
  install_packages
  install_node
  create_user_and_directories
  deploy_app
  install_configs
  # Shown before activation, so a failed service cannot hide the only copy of the password.
  print_credentials
  activate

  if ((DRY_RUN)); then
    log 'Dry run finished. Nothing was changed.'
  else
    log 'KidNet is installed. Check it with: sudo /opt/kidnet/system/pi-os/verify-airgap.sh'
  fi
}

main "$@"
