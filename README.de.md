# RetroPaint

[English](README.md) | **Deutsch**

<img src="icons/logo.png" alt="RetroPaint" width="256">

Bildbearbeitung im Stil der 90er-Jahre, aufgebaut wie Paint Shop Pro 4.12.
Läuft im Browser – unter Linux, macOS und Windows (Chrome/Chromium, Edge, Brave, Firefox) –, lässt sich als App installieren und funktioniert danach auch offline.

**▶ Gleich ausprobieren: [https://al-nafuur.github.io/retropaint/](https://al-nafuur.github.io/retropaint/)**

## Warum RetroPaint?

Paint Shop Pro 4.12 von Jasc Software (1996) war für viele *das* Bildbearbeitungsprogramm: schnell, übersichtlich, alles mit wenigen Klicks erreichbar. Es läuft aber nur unter Windows.

Seit Windows 10 im Oktober 2025 keine Updates mehr bekommt und Windows 11 auf vielen älteren Rechnern gar nicht läuft, wechseln viele zu Linux. Dort gab es aber nichts, das sich so bedienen lässt wie PSP 4.

RetroPaint ist deshalb als Web-App (PWA) gebaut. So läuft es auf jedem Betriebssystem mit einem aktuellen Browser, ohne dass man an Windows gebunden ist. Menüs, Werkzeuge, Knöpfe und Dialoge sind so angeordnet wie im Original, damit man sofort loslegen kann.

## Starten

| Weg | Befehl | Hinweis |
|---|---|---|
| Online (GitHub Pages) | [https://al-nafuur.github.io/retropaint/](https://al-nafuur.github.io/retropaint/) öffnen | In Chrome/Chromium/Edge/Brave: *File > Install RetroPaint* oder der Knopf ganz rechts in der Symbolleiste (erscheint, sobald der Browser die Installation anbietet). Danach eigenes Fenster, Startmenü-Eintrag, Bilder per Doppelklick öffnen, läuft offline. |
| Eigenes App-Fenster (empfohlen unter Linux) | `./start.sh [bilder...]` | Nutzt Chromium/Chrome ohne Webserver. Speichert direkt in Dateien. |
| Ins Anwendungsmenü eintragen | `./install-desktop.sh` | Danach „RetroPaint“ im Menü und „Öffnen mit → RetroPaint“ im Dateimanager. |
| Als PWA installieren | `./serve.sh` | Öffnet `http://127.0.0.1:8412`; in Chromium im Menü „RetroPaint installieren“ wählen. Danach funktioniert die App auch ohne Server. |
| Einfach so | `index.html` im Browser öffnen | Funktioniert in Chromium und Firefox. |

In Firefox wird beim Speichern eine Datei in den Download-Ordner gelegt (Firefox kann keine Dateien direkt überschreiben).

## Funktionen (Auszug)

- **Aufbau wie PSP 4.12:** Symbolleiste, Werkzeugleiste (16 Werkzeuge) und Steuerpalette – standardmäßig alle in einer Kopfzeile. Jede Leiste lässt sich am Griff links verschieben: in eine andere Zeile, in eine neue Zeile oder frei schwebend (Doppelklick auf die Titelleiste dockt sie wieder an; View > Toolbar Layout setzt die Anordnung zurück). Farbpalette rechts, Histogramm als schwebendes Fenster. Oberfläche englisch (Deutsch unter File > Preferences).
- **Werkzeuge:** Zoom, Verschieben, Auswahl (Rechteck/Quadrat/Ellipse/Kreis), Freihand (frei/Punkt zu Punkt), Zauberstab, Pipette,
  Pinsel, Klonpinsel, Farbe ersetzen, Retuschieren (15 Modi), Radierer, Airbrush, Füllen (Farbe, 3 Verläufe, Muster), Text, Linie (normal/Bézier/frei), Formen
- **Pinselspitzen** (Form, Größe, Deckfähigkeit, Härte, Dichte, Schritt) und **Papiertexturen**
- **Auswahlen:** hinzufügen (Umschalt)/abziehen (Strg), weiche Kante, schwebende Auswahl, verankern, umkehren, erweitern/verkleinern, laden/speichern
- **Masken:** neu (alles/Auswahl/aus Bild), bearbeiten, anzeigen, umkehren, laden/speichern
- **Bild:** spiegeln, drehen (auch frei), Rand, Zuschneiden, Größe ändern/Neu aufbauen, 15 Verformungen + Browser,
  Filter (Weichzeichnen, Kanten, Rauschen, Schärfen, Andere) + Filterbrowser, benutzerdefinierte 5×5-Filter, Bildarithmetik
- **Farben:** Helligkeit/Kontrast, Gamma, Lichter/Mitteltöne/Schatten, Farbton/Sättigung/Helligkeit, RGB, Kolorieren, Graustufen,
  Ausgleichen/Strecken, Negativ, Posterisieren, Solarisieren, Farbtiefe verringern (2/16/256/32K/64K/X Farben, mit Rasterung), Palette bearbeiten/laden/speichern (JASC-PAL),
  Palettentransparenz (eine transparente Farbe, als Schachbrett angezeigt)
- **Dateien:** öffnen PNG, JPEG, GIF, BMP, WebP, TIFF, TGA, PCX, ICO, SVG – speichern PNG, JPEG, GIF, BMP, WebP, TIFF, TGA, PCX;
  Transparenz bleibt bei GIF, PNG, TIFF und WebP erhalten; Liste zuletzt geöffneter Dateien; Durchsuchen (Miniaturen), Stapelkonvertierung; Drucken mit Seite einrichten (Papierformat, Ränder, Zentrieren, Skalierung oder an Seite anpassen)
- **Scannen (Linux):** File > Acquire und File > Select Source scannen mit NAPS2 oder ersatzweise scanimage (SANE) – Flachbett, Einzug und Duplex; jede Seite öffnet sich in einem eigenen Fenster. Dafür braucht es den kleinen [Scan-Helfer](scan-helper/README.md), siehe unten.
- **Sonstiges:** Bildschirmaufnahme, mehrstufiges Rückgängig/Wiederherstellen, Wiederholen, Vorschau (Proof) in allen Effekt-Dialogen,
  Histogramm, mehrere Bildfenster (überlappend/nebeneinander), deutsch/englisch umschaltbar

Änderungen je Version: [CHANGELOG.md](CHANGELOG.md) (englisch)

## Scannen

Ein Browser darf Scanner nicht selbst ansprechen. Unter Linux nutzt RetroPaint deshalb ein kleines Hilfsprogramm, das
[NAPS2](https://www.naps2.com/) über die Kommandozeile aufruft oder, wenn NAPS2 fehlt, `scanimage` aus SANE (Paket `sane-utils`).
Den Helfer einmalig im Terminal installieren:

```sh
curl -fsSL https://al-nafuur.github.io/retropaint/scan-helper/install.sh | sh
```

oder aus einer Kopie dieses Repositorys: `sh scan-helper/install.sh`. Danach in RetroPaint *File > Acquire* wählen.
Beim ersten Scan fragt der Browser, ob er `retropaint-scan`-Links öffnen und auf Geräte im lokalen Netzwerk zugreifen darf; beides erlauben.
Wie es funktioniert und wie man den Helfer wieder entfernt: [scan-helper/README.md](scan-helper/README.md) (englisch).

## Eigene Kopie veröffentlichen (GitHub Pages)

1. Das Repository auf GitHub forken (oder einen Klon in ein eigenes, neues Repository pushen).
2. Im Repository: *Settings > Pages > Build and deployment*: Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, *Save*.
3. Nach etwa einer Minute ist die App unter `https://<benutzername>.github.io/retropaint/` erreichbar.

Alle Pfade sind relativ, der Repository-Name ist also frei wählbar. Updates: einfach erneut pushen. Der Service Worker lädt immer zuerst aus dem Netz, installierte Apps bekommen die neue Version beim nächsten Start mit Internetverbindung (GitHub Pages puffert bis zu 10 Minuten).

## Logo

Zusammengesetzt aus zwei Entwürfen in `icons/`: Hügellandschaft, Fenster und Schriftzug aus „RetroPaint mit grüner Pixel-Hügellandschaft.png“, Farbpalette und Pinsel aus „RetroPaint Pixelkunst-Logo.png“. Das Ergebnis liegt als Arbeitsdatei in `icons/logo-master.png` (1254×1254) und darf von Hand nachbearbeitet werden. Danach erzeugt `python3 tools/make_icons.py` (braucht nur Pillow) daraus alle Größen (`--neu` setzt die Arbeitsdatei neu aus den Entwürfen zusammen und überschreibt Handarbeit): `icon-192/512.png` und `logo.png` (mit Schriftzug), `icon-32/64.png` (nur Palette und Pinsel, für Favicon und Info-Dialog) sowie `icon-maskable-192/512.png` (mit schwarzem Rand für Android/ChromeOS).

## Selbsttest

`index.html?selftest` öffnen – der Fenstertitel zeigt danach `SELFTEST fails=0`.

## Mit KI-Unterstützung entstanden

RetroPaint ist mit Hilfe von KI entstanden, und das soll hier offen stehen:

- **Programmcode, Tests und diese Anleitung** hat Claude (Anthropic) in Claude Code geschrieben. Was RetroPaint können soll und wie es aussieht, habe ich vorgegeben, mit Screenshots und Farbmessungen am Original geprüft und so lange korrigieren lassen, bis es gepasst hat.
- **Logo:** zwei Entwürfe von ChatGPT (OpenAI). Claude hat sie per Skript zusammengesetzt, danach habe ich sie von Hand nachbearbeitet.

Fehler kann es trotzdem geben. Meldungen und Verbesserungen sind willkommen (Issues und Pull Requests).

## Lizenz

MIT, siehe [LICENSE](LICENSE).

## Hinweis

Paint Shop Pro ist eine Marke der Corel Corporation. RetroPaint ist ein unabhängiges Projekt, steht in keiner Verbindung zu Corel oder Jasc Software und enthält weder Code noch Grafiken des Originals.
