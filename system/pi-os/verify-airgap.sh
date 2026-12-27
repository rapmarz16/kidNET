#!/usr/bin/env bash
# Checks the on-device half of QA-01 (air gap) and QA-02 (captive portal). Changes no configuration.
# The rest needs real phones and laptops on the Wi-Fi: see README.md.
set -euo pipefail
export LC_ALL=C
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

GATEWAY=10.42.0.1
WELCOME_URL=http://kid.net/welcome
API=http://127.0.0.1:3000
FAILURES=0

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
  net.ipv6.conf.default.forwarding=0 net.ipv6.conf.wlan0.disable_ipv6=1 \
  net.ipv4.conf.all.send_redirects=0 net.ipv4.conf.wlan0.send_redirects=0 \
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
check 'wlan0 may use DNS and DHCP' contains "$input" 'iifname "wlan0" udp dport { 53, 67, 68 } accept'
check 'wlan0 may use DNS and HTTP over TCP' contains "$input" 'iifname "wlan0" tcp dport { 53, 80 } accept'
check 'wlan0 ping is rate-limited' contains "$input" 'iifname "wlan0" icmp type echo-request limit rate'
extra="$(grep accept <<<"$input" |
  grep -vE 'iifname "lo" accept|ct state (established,related|related,established) accept' |
  grep -vE 'iifname "wlan0" (udp dport \{ 53, 67, 68 \}|tcp dport \{ 53, 80 \}|icmp type echo-request limit rate .*) accept' |
  grep -vE 'iifname "eth0" tcp dport 22 accept' || true)"
check 'nftables accepts no other inbound traffic' equals "$extra" ''
if contains "$input" 'iifname "eth0" tcp dport 22 accept'; then
  note 'SSH from eth0 is allowed (KIDNET_ALLOW_ETH_SSH=1)'
fi

check "wlan0 has $GATEWAY/24" contains "$(capture ip -4 -o address show dev wlan0)" "inet $GATEWAY/24 "
check 'hostapd isolates clients' grep -qx 'ap_isolate=1' /etc/hostapd/hostapd.conf
check 'hostapd.conf is private' equals "$(capture stat -c %a /etc/hostapd/hostapd.conf)" 600
check 'dnsmasq excludes loopback in defaults' grep -qx 'DNSMASQ_EXCEPT="lo"' /etc/default/dnsmasq
check 'dnsmasq ignores resolvconf' grep -qx 'IGNORE_RESOLVCONF=yes' /etc/default/dnsmasq
check 'wlan0 is an access point' contains "$(capture iw dev wlan0 info)" 'type AP'

for unit in nftables kidnet-wlan0 hostapd dnsmasq nginx kidnet-server; do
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

echo
if ((FAILURES)); then
  echo "$FAILURES check(s) failed."
  exit 1
fi
echo 'All on-device checks passed. Finish QA-01 and QA-02 with real devices on the Wi-Fi (README.md).'
