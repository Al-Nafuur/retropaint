# RetroPaint

**English** | [Deutsch](README.de.md)

<img src="icons/logo.png" alt="RetroPaint" width="256">

A 1990s-style image editor, laid out like Paint Shop Pro 4.12.
It runs in the browser on Linux, macOS and Windows (Chrome/Chromium, Edge, Brave, Firefox), can be installed as an app and then also works offline.

**▶ Try it now: [https://al-nafuur.github.io/retropaint/](https://al-nafuur.github.io/retropaint/)**

## Why RetroPaint?

For many people, Paint Shop Pro 4.12 by Jasc Software (1996) was *the* image editor: fast, uncluttered, with everything just a few clicks away. But it only runs on Windows.

Windows 10 stopped getting updates in October 2025, and Windows 11 won't even run on many older computers, so lots of people are switching to Linux. Until now, nothing there worked the way PSP 4 does.

That's why RetroPaint is a web app (PWA). It runs on any operating system with a current browser, so you are not tied to Windows. Menus, tools, buttons and dialogs are arranged as in the original, so you can start right away.

## Getting started

| How | Command | Notes |
|---|---|---|
| Online (GitHub Pages) | open [https://al-nafuur.github.io/retropaint/](https://al-nafuur.github.io/retropaint/) | In Chrome/Chromium/Edge/Brave: *File > Install RetroPaint*, or the button at the far right of the toolbar (it appears once the browser offers installation). After that RetroPaint has its own window and a start menu entry, opens images by double-click and works offline. |
| Own app window (recommended on Linux) | `./start.sh [images...]` | Uses Chromium/Chrome without a web server. Saves directly to files. |
| Add to the application menu | `./install-desktop.sh` | Adds "RetroPaint" to the menu and "Open with → RetroPaint" to the file manager. |
| Install as a PWA locally | `./serve.sh` | Opens `http://127.0.0.1:8412`; choose "Install RetroPaint" in Chromium's menu. After that the app also works without the server. |
| Just open it | open `index.html` in the browser | Works in Chromium and Firefox. |

In Firefox, saving puts a file into the Downloads folder (Firefox cannot overwrite files directly).

## Features (selection)

- **Layout like PSP 4.12:** toolbar, tool palette (16 tools) and control palette, all in one header row by default. Each bar can be dragged by the grip on its left: into another row, into a new row or out as a floating window. Double-click the title bar to dock it again; View > Toolbar Layout resets the arrangement. Color palette on the right, histogram as a floating window. English UI (German under File > Preferences).
- **Tools:** zoom, mover, selection (rectangle/square/ellipse/circle), freehand (freehand/point to point), magic wand, dropper, paintbrush, clone brush, color replacer, retouch (15 modes), eraser, airbrush, flood fill (color, 3 gradients, pattern), text, line (normal/Bézier/freehand), shapes
- **Brush tips** (shape, size, opacity, hardness, density, step) and **paper textures**
- **Selections:** add (Shift)/subtract (Ctrl), feather, floating selection, defloat, invert, expand/contract, load/save
- **Masks:** new (show all/from selection/from image), edit, view, invert, load/save
- **Image:** flip, mirror, rotate (also by any angle), add borders, crop, resize/resample, 15 deformations + deformation browser,
  filters (blur, edge, noise, sharpen, other) + filter browser, user-defined 5×5 filters, image arithmetic
- **Colors:** brightness/contrast, gamma, highlight/midtone/shadow, hue/saturation/lightness, RGB, colorize, grayscale,
  equalize/stretch, negative, posterize, solarize, decrease color depth (2/16/256/32K/64K/X colors, with dithering), edit/load/save palette (JASC-PAL),
  palette transparency (one transparent color, shown as a checkerboard)
- **Files:** open PNG, JPEG, GIF, BMP, WebP, TIFF, TGA, PCX, ICO, SVG; save PNG, JPEG, GIF, BMP, WebP, TIFF, TGA, PCX;
  transparency is kept for GIF, PNG, TIFF and WebP; recent files list; browse (thumbnails), batch conversion; print with page setup (paper size, margins, centering, scale or fit to page)
- **Scanning (Linux):** File > Acquire and File > Select Source scan with NAPS2 or, as a fallback, scanimage (SANE) – flatbed, document feeder and duplex; every page opens in its own window. Needs the small [scan helper](scan-helper/README.md), see below.
- **Other:** screen capture, multi-level undo/redo, repeat last command, preview (proof) in all effect dialogs,
  histogram, multiple image windows (cascade/tile), English/German switchable

What changed in each version: [CHANGELOG.md](CHANGELOG.md)

## Scanning

A browser may not talk to scanners itself. On Linux, RetroPaint therefore uses a small helper program that runs
[NAPS2](https://www.naps2.com/) on the command line or, if NAPS2 is missing, `scanimage` from SANE (package `sane-utils`).
Install the helper once in a terminal:

```sh
curl -fsSL https://al-nafuur.github.io/retropaint/scan-helper/install.sh | sh
```

or, from a copy of this repository: `sh scan-helper/install.sh`. Then choose *File > Acquire* in RetroPaint.
On the first scan the browser asks whether it may open `retropaint-scan` links and access devices on the local network; allow both.
How it works and how to remove it: [scan-helper/README.md](scan-helper/README.md).

## Publishing your own copy (GitHub Pages)

1. Fork the repository on GitHub (or push a clone to a new repository of your own).
2. In the repository: *Settings > Pages > Build and deployment*: Source "Deploy from a branch", branch `main`, folder `/ (root)`, *Save*.
3. After about a minute the app is available at `https://<username>.github.io/retropaint/`.

All paths are relative, so the repository name doesn't matter. To update, just push again. The service worker always tries the network first, so installed apps get the new version the next time they start with an internet connection (GitHub Pages caches for up to 10 minutes).

## Logo

Combined from two drafts in `icons/`:
- hill landscape, window and lettering from "RetroPaint mit grüner Pixel-Hügellandschaft.png"
- palette and brush from "RetroPaint Pixelkunst-Logo.png"

The result is the working file `icons/logo-master.png` (1254×1254), which can be retouched by hand. `python3 tools/make_icons.py` (needs only Pillow) then generates all sizes from it:
- `icon-192/512.png` and `logo.png`, with lettering
- `icon-32/64.png`, palette and brush only, for the favicon and the About dialog
- `icon-maskable-192/512.png`, with a black border for Android/ChromeOS

The option `--neu` rebuilds the working file from the drafts and **overwrites any manual retouching**.

## Self-test

Open `index.html?selftest`. When it is done, the window title shows `SELFTEST fails=0`.

## Made with AI assistance

RetroPaint was made with the help of AI, and that should be stated openly:

- **Program code, tests and this guide** were written by Claude (Anthropic) in Claude Code. I decided what RetroPaint should do and how it should look, checked it against the original with screenshots and color measurements, and had it corrected until it was right.
- **Logo:** two drafts by ChatGPT (OpenAI). Claude combined them with a script, and I then retouched the result by hand.

There may still be bugs. Bug reports and improvements are welcome (issues and pull requests).

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

Paint Shop Pro is a trademark of Corel Corporation. RetroPaint is an independent project. It is not affiliated with Corel or Jasc Software and contains no code or graphics from the original.
