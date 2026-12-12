#!/bin/sh
# RetroPaint im eigenen App-Fenster starten (ohne Webserver).
# Bilddateien können als Argumente übergeben werden:  ./start.sh bild1.png bild2.jpg
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="$(python3 - "$DIR" "$@" <<'PY'
import sys, os, urllib.parse as u
d = sys.argv[1]
q = '&'.join('open=' + u.quote('file://' + u.quote(os.path.abspath(f)), safe='') for f in sys.argv[2:])
print('file://' + u.quote(d + '/index.html') + ('?' + q if q else ''))
PY
)"
PROFILE="${XDG_DATA_HOME:-$HOME/.local/share}/retropaint/browser-profile"
for b in chromium chromium-browser google-chrome google-chrome-stable brave-browser microsoft-edge; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --user-data-dir="$PROFILE" --class=RetroPaint --allow-file-access-from-files \
      --no-first-run --no-default-browser-check --app="$URL"
  fi
done
exec firefox --new-window "$URL"
