#!/bin/sh
# Installs the RetroPaint scan helper for the current user (no root needed).
#   sh install.sh               install or update
#   sh install.sh --uninstall   remove it again
# Also works as:  curl -fsSL https://al-nafuur.github.io/retropaint/scan-helper/install.sh | sh
set -e
BASE_URL="https://al-nafuur.github.io/retropaint/scan-helper"
BIN_DIR="$HOME/.local/bin"
BIN="$BIN_DIR/retropaint-scan"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
DESKTOP="$APP_DIR/retropaint-scan.desktop"
MIME="x-scheme-handler/retropaint-scan"

if [ "$1" = "--uninstall" ]; then
  [ -x "$BIN" ] && "$BIN" --stop 2>/dev/null || true
  rm -f "$BIN" "$DESKTOP"
  for f in "${XDG_CONFIG_HOME:-$HOME/.config}/mimeapps.list" "$APP_DIR/mimeapps.list"; do
    [ -f "$f" ] && sed -i '/^x-scheme-handler\/retropaint-scan=/d' "$f"
  done
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$APP_DIR" 2>/dev/null || true
  rm -rf "${XDG_CACHE_HOME:-$HOME/.cache}/retropaint-scan"
  echo "RetroPaint scan helper removed."
  exit 0
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 is missing. Install it first, e.g.: sudo apt install python3" >&2
  exit 1
fi

mkdir -p "$BIN_DIR" "$APP_DIR"
SRC="$(dirname "$0")/retropaint-scan"
if [ -f "$SRC" ]; then
  cp "$SRC" "$BIN.new"
elif command -v curl >/dev/null 2>&1; then
  curl -fsSL "$BASE_URL/retropaint-scan" -o "$BIN.new"
elif command -v wget >/dev/null 2>&1; then
  wget -qO "$BIN.new" "$BASE_URL/retropaint-scan"
else
  echo "Neither curl nor wget found – download retropaint-scan from $BASE_URL yourself and run this script next to it." >&2
  exit 1
fi
head -n 1 "$BIN.new" | grep -q python3 || { rm -f "$BIN.new"; echo "Download failed." >&2; exit 1; }
chmod 755 "$BIN.new"
# a running old version stops, the browser starts the new one on the next scan
[ -x "$BIN" ] && "$BIN" --stop 2>/dev/null || true
mv "$BIN.new" "$BIN"

cat > "$DESKTOP" <<EOF
[Desktop Entry]
Type=Application
Name=RetroPaint Scan Helper
Comment=Lets RetroPaint scan with NAPS2 or scanimage
Exec="$BIN" %u
MimeType=$MIME;
NoDisplay=true
Terminal=false
EOF
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$APP_DIR" 2>/dev/null || true
if command -v xdg-mime >/dev/null 2>&1; then
  xdg-mime default retropaint-scan.desktop "$MIME"
else
  echo "Note: xdg-mime not found; your desktop may not know the retropaint-scan: links yet." >&2
fi

echo "RetroPaint scan helper installed: $BIN"
if command -v naps2 >/dev/null 2>&1 || (command -v flatpak >/dev/null 2>&1 && flatpak info com.naps2.Naps2 >/dev/null 2>&1); then
  echo "Scanning with: NAPS2$(command -v scanimage >/dev/null 2>&1 && echo ' (scanimage as fallback)')"
elif command -v scanimage >/dev/null 2>&1; then
  echo "Scanning with: scanimage (NAPS2 not found – optional, see https://www.naps2.com/download)"
else
  echo "Neither NAPS2 nor scanimage was found. Install one of them:"
  echo "  NAPS2:     https://www.naps2.com/download"
  echo "  scanimage: sudo apt install sane-utils sane-airscan"
fi
echo "In RetroPaint choose File > Acquire. The browser asks once whether it may open retropaint-scan links."
