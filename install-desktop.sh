#!/bin/sh
# Trägt RetroPaint ins Anwendungsmenü ein (inkl. "Öffnen mit RetroPaint" für Bilddateien).
DIR="$(cd "$(dirname "$0")" && pwd)"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$APPS"
cat > "$APPS/retropaint.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=RetroPaint
GenericName=Image Editor
GenericName[de]=Bildbearbeitung
Comment=Classic 1990s-style image editor
Comment[de]=Bildbearbeitung im klassischen 90er-Jahre-Stil
Exec="$DIR/start.sh" %F
Icon=$DIR/icons/icon-512.png
Terminal=false
Categories=Graphics;2DGraphics;RasterGraphics;
MimeType=image/png;image/jpeg;image/gif;image/bmp;image/webp;image/x-tga;image/x-pcx;
StartupWMClass=RetroPaint
DESKTOP
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" >/dev/null 2>&1
echo "RetroPaint wurde ins Anwendungsmenü eingetragen: $APPS/retropaint.desktop"
