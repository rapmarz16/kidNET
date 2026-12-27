#!/usr/bin/env bash
# Serves every ZIM file in the library to kidnet-server. Restart kiwix-serve.service after adding one.
set -euo pipefail

ZIM_DIR=/srv/kidnet/zims

shopt -s nullglob
zims=("$ZIM_DIR"/*.zim)

if ((${#zims[@]} == 0)); then
  echo "No ZIM files in $ZIM_DIR yet; nothing to serve."
  exit 0
fi

exec kiwix-serve --address=127.0.0.1 --port=8081 "${zims[@]}"
