#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url='http://127.0.0.1:3100/'
launch() {
  open -a 'Google Chrome' "$url" || open "$url"
}
running() {
  curl --silent --fail --max-time 1 "$url" | grep -q '100x Hackathon'
}
if running; then
  launch
  exit 0
fi
if ! command -v node >/dev/null; then
  echo 'Install Node.js 20.12 or later to launch the demos.'
  exit 1
fi
export PORT=3100
( for attempt in {1..50}; do
    if running; then launch; exit 0; fi
    sleep 0.1
  done
) &
exec node showcase/server.mjs
