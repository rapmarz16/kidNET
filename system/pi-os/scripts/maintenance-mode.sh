#!/usr/bin/env bash
# Opens or closes this appliance's own way out over Ethernet:
#   maintenance-mode.sh open 15|30|60
#   maintenance-mode.sh close
# Only traffic that starts on the appliance itself is affected. The kids' network is never routed
# anywhere, open or closed: that is the forward policy in templates/nftables/kidnet.nft.tmpl.
#
# Without root rights (kidnet-server) this starts kidnet-maintenance@.service, which runs it again
# as root with one combined argument, such as open-30.
set -euo pipefail
export LC_ALL=C
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

INSTALL_ENV=/etc/kidnet/install.env
IFACE_REGEX='^[a-zA-Z0-9._-]{1,15}$'

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

REQUEST="${1:-}"
if (($# == 2)) && [[ "$1" == open ]]; then
  REQUEST="open-$2"
elif (($# != 1)); then
  REQUEST=''
fi
case "$REQUEST" in
  open-15 | open-30 | open-60) MINUTES="${REQUEST#open-}" ;;
  close) MINUTES='' ;;
  *) die 'Usage: maintenance-mode.sh open 15|30|60, or maintenance-mode.sh close' ;;
esac

if ((EUID != 0)); then
  exec systemctl --no-ask-password start "kidnet-maintenance@$REQUEST.service"
fi

saved_env() { # <key> <default>
  local value=''
  if [[ -r "$INSTALL_ENV" ]]; then
    value="$(sed -n "s/^${1}=//p" "$INSTALL_ENV" | tail -n 1 | tr -d "\"'")"
  fi
  printf '%s' "${value:-$2}"
}

ETH_IF="$(saved_env KIDNET_ETH_IF eth0)"
WLAN_IF="$(saved_env KIDNET_WLAN_IF wlan0)"
[[ "$ETH_IF" =~ $IFACE_REGEX && "$WLAN_IF" =~ $IFACE_REGEX ]] || die "Invalid interface in $INSTALL_ENV"
if [[ "$ETH_IF" == "$WLAN_IF" ]]; then
  if [[ -n "$MINUTES" ]]; then die "$ETH_IF is the kids' network, so it cannot be used for maintenance"; fi
  exit 0
fi

OPEN_UNTIL=''
if [[ -n "$MINUTES" ]]; then OPEN_UNTIL="elements = { \"$ETH_IF\" timeout ${MINUTES}m }"; fi

# One transaction, so the rules are never half applied. The kernel removes the interface from the
# set when its time is over, even if nothing is running to close the window.
nft -f - <<RULES
add table inet kidnet_maintenance
delete table inet kidnet_maintenance
table inet kidnet_maintenance {
  set open_uplink {
    type ifname
    flags timeout
    $OPEN_UNTIL
  }

  chain output {
    type filter hook output priority 10; policy accept;
    oifname != "$ETH_IF" accept
    # Answers to connections from outside, such as SSH when KIDNET_ALLOW_ETH_SSH=1.
    ct direction reply accept
    # Keeps the DHCP lease and IPv6 neighbours alive while closed.
    udp dport { 67, 547 } accept
    meta l4proto ipv6-icmp accept
    oifname @open_uplink accept
    drop
  }
}
RULES
