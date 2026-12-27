#!/usr/bin/env bash
# Sets the appliance wall clock from a validated UTC ISO-8601 timestamp and persists to RTC.
set -euo pipefail

ISO_REGEX='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$'

if (($# != 1)) || [[ "$1" == *$'\n'* ]] || [[ ! "$1" =~ $ISO_REGEX ]]; then
  printf 'ERROR: Expected a single UTC ISO-8601 timestamp (YYYY-MM-DDTHH:MM:SS[.sss]Z)\n' >&2
  exit 1
fi

date -u -s "$1" >/dev/null
hwclock -w 2>/dev/null || true
fake-hwclock save 2>/dev/null || true
