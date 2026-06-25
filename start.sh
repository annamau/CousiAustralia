#!/usr/bin/env bash
# One-command launcher for "Despedida de Pablo".
# Builds the web bundle (TV + phone) and starts the LAN server on :8080.
#
#   ./start.sh
#
# Then on the laptop: open the printed TV URL, press F for fullscreen.
# Guests scan the QR on the TV with their phones (same WiFi).
#
# IMPORTANT: keep the TV browser tab FOCUSED and in fullscreen during play —
# a backgrounded/minimized tab gets its animation throttled by the browser.
set -e
cd "$(dirname "$0")"

if [ ! -d node_modules ]; then
  echo "Installing dependencies (first run)…"
  npm install
fi

echo "Building the web bundle…"
npm run build

echo ""
echo "Starting the server…  (Ctrl+C to stop)"
echo ""
exec node server/index.js
