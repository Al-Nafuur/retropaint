#!/bin/sh
# Startet einen lokalen Webserver, damit RetroPaint im Browser als App (PWA) installiert werden kann.
# Danach: http://127.0.0.1:8412 öffnen und im Chromium-Menü "RetroPaint installieren" wählen.
cd "$(dirname "$0")" || exit 1
PORT=8412
if ! (ss -ltn 2>/dev/null | grep -q ":$PORT "); then
  setsid nohup python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
  sleep 0.7
fi
echo "RetroPaint läuft unter http://127.0.0.1:$PORT/"
xdg-open "http://127.0.0.1:$PORT/index.html" >/dev/null 2>&1 &
