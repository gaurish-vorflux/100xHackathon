#!/bin/sh
# Build the calendar bridge if needed, then open the station.
# Pass --demo to try it with made-up events (no calendar access needed).
set -e
cd "$(dirname "$0")"

app=build/CalBridge.app
bin=$app/Contents/MacOS/CalBridge
if [ ! -x "$bin" ] || [ bridge/CalBridge.swift -nt "$bin" ] || [ bridge/Info.plist -nt "$app/Contents/Info.plist" ]; then
  echo "Building calendar bridge..."
  mkdir -p "$app/Contents/MacOS"
  cp bridge/Info.plist "$app/Contents/Info.plist"
  swiftc -O bridge/CalBridge.swift -o "$bin"
  codesign --force --sign - "$app"
fi

case " $* " in
  *" --no-open "*) ;;
  *) (sleep 1; open "http://127.0.0.1:8765") & ;;
esac
exec python3 server.py $(printf '%s\n' "$@" | grep -v '^--no-open$' || true)
