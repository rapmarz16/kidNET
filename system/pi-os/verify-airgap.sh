#!/usr/bin/env bash
# Checks the on-device half of QA-01 (air gap) and QA-02 (captive portal), plus storage wear, USB
# and maintenance mode. Changes no configuration.
# The rest needs real phones and laptops on the Wi-Fi: see README.md.
set -euo pipefail
export LC_ALL=C
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

GATEWAY=10.42.0.1
WELCOME_URL=http://kid.net/welcome
API=http://127.0.0.1:3000
INSTALL_ENV=/etc/kidnet/install.env
IFACE_REGEX='^[a-zA-Z0-9._-]{1,15}$'
FAILURES=0

saved_env() {
  [[ -r "$INSTALL_ENV" ]] || return 0
  sed -n "s/^${1}=//p" "$INSTALL_ENV" | tail -n 1 | tr -d "\"'"
}

WLAN_IF="${KIDNET_WLAN_IF:-$(saved_env KIDNET_WLAN_IF)}"
WLAN_IF="${WLAN_IF:-wlan0}"
ETH_IF="${KIDNET_ETH_IF:-$(saved_env KIDNET_ETH_IF)}"
ETH_IF="${ETH_IF:-eth0}"
WIFI_ENABLED="${KIDNET_WIFI_ENABLED:-$(saved_env KIDNET_WIFI_ENABLED)}"
WIFI_ENABLED="${WIFI_ENABLED:-1}"

if [[ ! "$WLAN_IF" =~ $IFACE_REGEX ]] || [[ ! "$ETH_IF" =~ $IFACE_REGEX ]] ||
  [[ "$WIFI_ENABLED" != 0 && "$WIFI_ENABLED" != 1 ]]; then
  echo 'Invalid KIDNET_WLAN_IF, KIDNET_ETH_IF, or KIDNET_WIFI_ENABLED.' >&2
  exit 2
fi
WLAN_IF_RE="${WLAN_IF//./\\.}"
ETH_IF_RE="${ETH_IF//./\\.}"

pass() { printf 'PASS  %s\n' "$1"; }
fail() {
  printf 'FAIL  %s\n' "$1"
  FAILURES=$((FAILURES + 1))
}
note() { printf 'NOTE  %s\n' "$1"; }

# check <description> <command...>: passes when the command succeeds.
check() {
  local description="$1"
  shift
  if "$@" >/dev/null 2>&1; then pass "$description"; else fail "$description"; fi
}

equals() { [[ "$1" == "$2" ]]; }
contains() { [[ "$1" == *"$2"* ]]; }
# Collects output for a check. A failing command yields what it printed, and the check then fails.
capture() { "$@" 2>/dev/null || true; }
fetch() { capture curl -sS --noproxy '*' --max-time 5 "$@"; }

if ((EUID != 0)); then
  echo 'Run this with sudo.' >&2
  exit 2
fi

echo '--- QA-01: air gap ---'

for setting in net.ipv4.ip_forward=0 net.ipv6.conf.all.forwarding=0 \
  net.ipv6.conf.default.forwarding=0 "net.ipv6.conf.$WLAN_IF.disable_ipv6=1" \
  net.ipv4.conf.all.send_redirects=0 "net.ipv4.conf.$WLAN_IF.send_redirects=0" \
  net.ipv4.ip_nonlocal_bind=1; do
  name="${setting%=*}"
  path="/proc/sys/${name//.//}"
  # With IPv6 compiled out or disabled at boot there is nothing to forward.
  if [[ "$name" == net.ipv6.* && ! -e /proc/sys/net/ipv6 ]]; then
    pass "$name (IPv6 is not available)"
  else
    check "$setting" equals "$(capture cat "$path")" "${setting#*=}"
  fi
done

forward="$(capture nft -n list chain inet kidnet_filter forward)"
check 'nftables forward policy is drop' contains "$forward" 'policy drop'
check 'nftables forward chain accepts nothing' equals "$(grep -c accept <<<"$forward" || true)" 0

input="$(capture nft -n list chain inet kidnet_filter input)"
check 'nftables input policy is drop' contains "$input" 'policy drop'
check 'nftables drops invalid packets' contains "$input" 'ct state invalid drop'
check "$WLAN_IF may use DNS and DHCP" contains "$input" "iifname \"$WLAN_IF\" udp dport { 53, 67, 68 } accept"
check "$WLAN_IF may use DNS and HTTP over TCP" contains "$input" "iifname \"$WLAN_IF\" tcp dport { 53, 80 } accept"
check "$WLAN_IF ping is rate-limited" contains "$input" "iifname \"$WLAN_IF\" icmp type echo-request limit rate"
extra="$(grep accept <<<"$input" |
  grep -vE 'iifname "lo" accept|ct state (established,related|related,established) accept' |
  grep -vE "iifname \"$WLAN_IF_RE\" (udp dport \\{ 53, 67, 68 \\}|tcp dport \\{ 53, 80 \\}|icmp type echo-request limit rate .*) accept" |
  grep -vE "iifname \"$ETH_IF_RE\" tcp dport 22 accept" || true)"
check 'nftables accepts no other inbound traffic' equals "$extra" ''
if contains "$input" "iifname \"$ETH_IF\" tcp dport 22 accept"; then
  note "SSH from $ETH_IF is allowed (KIDNET_ALLOW_ETH_SSH=1)"
fi

check "$WLAN_IF has $GATEWAY/24" contains "$(capture ip -4 -o address show dev "$WLAN_IF")" "inet $GATEWAY/24 "
check 'dnsmasq excludes loopback in defaults' grep -qx 'DNSMASQ_EXCEPT="lo"' /etc/default/dnsmasq
check 'dnsmasq ignores resolvconf' grep -qx 'IGNORE_RESOLVCONF=yes' /etc/default/dnsmasq

units=(nftables kidnet-wlan0 dnsmasq nginx kidnet-server)
if [[ "$WIFI_ENABLED" == 1 ]]; then
  check 'hostapd isolates clients' grep -qx 'ap_isolate=1' /etc/hostapd/hostapd.conf
  check 'hostapd.conf is private' equals "$(capture stat -c %a /etc/hostapd/hostapd.conf)" 600
  check "$WLAN_IF is an access point" contains "$(capture iw dev "$WLAN_IF" info)" 'type AP'
  units+=(hostapd)
else
  note 'LAN-only mode (KIDNET_WIFI_ENABLED=0): skipping hostapd and Wi-Fi AP checks'
fi

for unit in "${units[@]}"; do
  check "$unit.service is active" systemctl is-active --quiet "$unit.service"
done

listeners="$(capture ss -H -tln | awk '{ print $4 }')"
# only_listener <port> <address>: the port is open on that address and no other.
only_listener() { equals "$(grep -E ":$1\$" <<<"$listeners" | sort -u)" "$2:$1"; }
check 'kidnet-server listens on 127.0.0.1:3000 only' only_listener 3000 127.0.0.1
check "nginx listens on $GATEWAY:80 only" only_listener 80 "$GATEWAY"
if compgen -G '/srv/kidnet/zims/*.zim' >/dev/null; then
  check 'kiwix-serve.service is active' systemctl is-active --quiet kiwix-serve.service
  check 'kiwix-serve listens on 127.0.0.1:8081 only' only_listener 8081 127.0.0.1
else
  check 'kiwix-serve.service has not failed' \
    equals "$(capture systemctl show -p Result --value kiwix-serve.service)" success
  note 'No ZIM files yet, so kiwix-serve has nothing to serve on 127.0.0.1:8081'
fi

echo '--- QA-02: captive portal ---'

health="$(fetch "http://$GATEWAY/api/health")"
check '/api/health is ok' contains "$health" '"status":"ok"'
check 'the simulator is off' contains "$health" '"devSimEnabled":false'
check '/api/dev/sim/state returns 404' \
  equals "$(fetch -o /dev/null -w '%{http_code}' "http://$GATEWAY/api/dev/sim/state")" 404
check '/api/capport advertises the portal' \
  contains "$(fetch "http://$GATEWAY/api/capport")" "\"venue-info-url\":\"http://kid.net\""

resolve() {
  capture node -e '
    const { Resolver } = require("node:dns/promises");
    const resolver = new Resolver({ timeout: 2000, tries: 2 });
    resolver.setServers([process.argv[1]]);
    resolver.resolve4(process.argv[2]).then((ips) => console.log(ips.join()));
  ' "$GATEWAY" "$1"
}
check "DNS answers example.com with $GATEWAY" equals "$(resolve example.com)" "$GATEWAY"
check "DNS answers bare names with $GATEWAY" equals "$(resolve kidnet)" "$GATEWAY"

# A benchmarking address stands in for a client, so no real device's state is touched. Only
# loopback callers may name a client, so the before and after checks talk to kidnet-server directly.
client="X-Forwarded-For: 198.18.$((RANDOM % 256)).$((RANDOM % 256))"
check '/api/capport is captive before Enter KidNet' \
  contains "$(fetch -H "$client" "$API/api/capport")" '"captive":true'

probes=(
  'captive.apple.com /hotspot-detect.html 200'
  'connectivitycheck.gstatic.com /generate_204 204'
  'clients3.google.com /gen_204 204'
  'www.msftconnecttest.com /connecttest.txt 200'
  'www.msftncsi.com /ncsi.txt 200'
  'detectportal.firefox.com /canonical.html 200'
)
for probe in "${probes[@]}"; do
  read -r host path _ <<<"$probe"
  check "$host$path redirects to the welcome page" equals \
    "$(fetch -o /dev/null -w '%{http_code} %{redirect_url}' -H "Host: $host" "http://$GATEWAY$path")" \
    "302 $WELCOME_URL"
done
fetch -o /dev/null -X POST -H "$client" "$API/api/capport/ack"
check '/api/capport is not captive after Enter KidNet' \
  contains "$(fetch -H "$client" "$API/api/capport")" '"captive":false'
for probe in "${probes[@]}"; do
  read -r _ path status <<<"$probe"
  check "$path reports success after Enter KidNet" equals \
    "$(fetch -o /dev/null -w '%{http_code}' -H "$client" "$API$path")" "$status"
done

check 'other sites redirect to the welcome page' equals \
  "$(fetch -o /dev/null -w '%{http_code} %{redirect_url}' -H 'Host: example.com' "http://$GATEWAY/")" \
  "302 $WELCOME_URL"
check 'the portal page loads' contains "$(fetch -H 'Host: kid.net' "http://$GATEWAY/")" '<title>KidNet</title>'
check 'the pack directory is not public' \
  equals "$(fetch -o /dev/null -w '%{http_code}' "http://$GATEWAY/_internal/packs/")" 404

if [[ -e /run/kidnet/dnsmasq.leases ]]; then
  check 'kidnet-server can read DHCP leases' runuser -u kidnet -- test -r /run/kidnet/dnsmasq.leases
else
  fail 'dnsmasq has created /run/kidnet/dnsmasq.leases'
fi

echo '--- SD card and eMMC wear ---'

# journald_setting <key>: the value in effect. Later files win, as in systemd itself.
journald_setting() {
  capture systemd-analyze cat-config systemd/journald.conf | sed -n "s/^${1}=//p" | tail -n 1
}
journal_is_capped() {
  [[ "$(journald_setting Storage)" == volatile || -n "$(journald_setting SystemMaxUse)" ]]
}
check 'the system journal is in memory or has a size limit' journal_is_capped
check '/run/kidnet is in memory (tmpfs)' equals "$(capture findmnt -n -o FSTYPE --target /run/kidnet)" tmpfs
nginx_conf="$(capture cat /etc/nginx/sites-enabled/kidnet)"
check 'nginx writes no access log' grep -qE '^[[:space:]]*access_log off;' <<<"$nginx_conf"
check 'the database uses write-ahead logging' \
  equals "$(capture runuser -u kidnet -- sqlite3 /var/lib/kidnet/kidnet.db 'PRAGMA journal_mode;')" wal

echo '--- USB drives ---'

SCRIPTS=/opt/kidnet/system/pi-os/scripts
udev_rule="$(capture grep -v '^#' /etc/udev/rules.d/99-kidnet-usb.rules)"
check 'udev hands USB drives to kidnet-usb-mount' contains "$udev_rule" 'kidnet-usb-mount@%k.service'
check 'USB drives are mounted ro,noexec,nosuid,nodev' \
  grep -qx 'MOUNT_OPTIONS=ro,noexec,nosuid,nodev' "$SCRIPTS/usb-watcher.sh"
while read -r target options; do
  [[ "$target" == /run/kidnet/usb/* ]] || continue
  for option in ro noexec nosuid nodev; do
    check "$target is mounted $option" contains ",$options," ",$option,"
  done
done < <(capture findmnt -rn -o TARGET,OPTIONS)

echo '--- Ethernet maintenance ---'

# The window may only ever affect packets that start on this appliance.
maintenance="$(capture nft -n list table inet kidnet_maintenance)"
if [[ "$WLAN_IF" == "$ETH_IF" ]]; then
  note "$ETH_IF is the kids' network, so maintenance mode is not available"
else
  check "$ETH_IF is closed to this appliance outside maintenance" contains "$maintenance" 'hook output'
  if contains "$maintenance" "\"$ETH_IF\" timeout"; then note 'An Ethernet maintenance window is open now'; fi
fi
hooks="$(grep -oE 'hook [a-z]+' <<<"$maintenance" | grep -v 'hook output' || true)"
check 'maintenance mode never touches forwarded or incoming traffic' equals "$hooks" ''
if [[ "$WLAN_IF" != "$ETH_IF" ]]; then
  check "maintenance mode never mentions $WLAN_IF" \
    equals "$(grep -c "\"$WLAN_IF_RE\"" <<<"$maintenance" || true)" 0
fi
check 'nothing else forwards packets' equals "$(capture nft -n list ruleset | grep -c 'hook forward' || true)" 1

echo
if ((FAILURES)); then
  echo "$FAILURES check(s) failed."
  exit 1
fi
echo 'All on-device checks passed. Finish QA-01 and QA-02 with real devices on the Wi-Fi (README.md).'
