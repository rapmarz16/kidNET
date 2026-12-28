#!/usr/bin/env bash
# Restarts kiwix-serve so that it serves newly added ZIM files. Takes no arguments.
# kidnet-server runs this without root rights; templates/polkit/50-kidnet.rules allows this one step.
set -euo pipefail
export LC_ALL=C

if (($# != 0)); then
  printf 'ERROR: reload-kiwix.sh takes no arguments\n' >&2
  exit 1
fi

# Adding several archives in a row must not run into the unit's start limit.
systemctl --no-ask-password reset-failed kiwix-serve.service || true
systemctl --no-ask-password restart kiwix-serve.service
