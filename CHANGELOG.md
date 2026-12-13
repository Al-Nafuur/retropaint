# Changelog

## 1.3 – 2026-12-13

- **Page Setup** (*File > Page Setup*), as in Paint Shop Pro: paper size (A3, A4, A5, B5, Letter, Legal) and orientation, margins, *Center on page*, scale in percent or width and height, and *Fit to page*. Options for greyscale, negative and printing the image name below the image. A preview shows where the image lands on the sheet; units are centimeters or inches.
- *File > Print* places the image exactly as set up. If the image is larger than the printable area, RetroPaint asks whether to fit it to the page. Before, every image was only shrunk to fit the page.
- **Image resolution (dpi)** is read from PNG, JPEG, TIFF, BMP and PCX files, set by scans and saved again with PNG, JPEG, BMP, PCX and TIFF. At 100 %, a page scanned at 300 dpi prints at its original size. Images without a resolution print at 72 dpi. *Image > Image Information* shows the resolution.
- New help topic *Printing*.

## 1.2.2 – 2026-12-13

- **Zooming resizes the image window**, as in Paint Shop Pro 4.12: the right and bottom edges follow the image size, at most up to the right and bottom edge of the workspace; the top left corner stays put. This was already available as *File > Preferences > Fit window to image when zooming*, but switched off. It is now on by default, also for existing settings; you can still switch it off there.
- The point under the zoom tool now stays in place when the window grows or shrinks.
- Greyscale images whose palette gets colors in *Colors > Edit Palette* become 256-color images, as in Paint Shop Pro. Before, colors painted into them afterwards could end up outside the palette.

## 1.2.1 – 2026-12-13

- **Faster scanning with NAPS2:** if NAPS2 has a profile for the scanner, the scan helper uses it automatically. The scanner then starts after about 1 second instead of about 10, because NAPS2 no longer searches all SANE drivers first. The settings in the Acquire dialog still take precedence.
- Without a profile, the helper remembers the scanner's glass size between runs, so it no longer searches for the scanner a second time before the first scan.
- Scan helper version 1.1 – update it with the same install command.
- **Palette images keep their palette**, as in Paint Shop Pro: in images with 2, 16 or 256 colors, painting, lines, shapes, fills, text, pasted images and effects are converted to the nearest palette color. Before, a 2-color image could end up with any number of colors.
  - Antialias is switched off for these images (greyed out in the control palette and the text dialog), so text and lines get hard edges.
  - Clicking the foreground or background color swatch shows the image palette to choose from; the swatches show the color that actually ends up in the image.
  - Greyscale images keep antialiasing; colors painted into them become grey.

## 1.2 – 2026-12-13

- **Scanning** with *File > Acquire* and *File > Select Source*, through a small helper program for Linux ([scan-helper](scan-helper/README.md)).
  - The helper runs NAPS2 on the command line; if NAPS2 is missing, it uses `scanimage` (SANE).
  - Flatbed, document feeder and duplex; color, greyscale or black and white; 75–600 dpi; whole glass, A4, A5, Letter or Legal.
  - Every page opens in its own window. Greyscale scans become 256-grey images, black-and-white scans 2-color images.
  - RetroPaint starts the helper through a `retropaint-scan://` link. The helper answers only on 127.0.0.1, only to RetroPaint and only with a random key, and stops after 10 minutes without a scan.

## 1.1.1 – 2026-12-13

- **Text tool:** the font list in *Add Text* showed only one font. It is now a real drop-down list with every font shown in its own typeface.
  - Without extra permission, RetroPaint checks about 90 common Linux, Windows and Mac fonts and lists the installed ones (this also works in Firefox).
  - *Load installed fonts* (Chrome/Edge) adds all installed fonts. Once the permission is granted, the dialog loads them automatically.
  - The generic fonts serif, monospace, cursive and fantasy now work; before, they were always drawn as sans-serif.

## 1.1 – 2026-12-13

- **Transparency** in the style of Paint Shop Pro 4: each image can have one transparent color.
  - *Colors > Set Palette Transparency* chooses the background color or a palette entry.
  - *Colors > View Palette Transparency* shows transparent pixels as a grey and white checkerboard.
  - Images with an alpha channel (GIF, PNG, TIFF, ICO, …) keep their transparency when opened. Pixels below 50 % opacity become transparent; semi-transparent pixels are blended onto white.
  - GIF, PNG, TIFF and WebP save the transparency. For JPEG, BMP, TGA and PCX, RetroPaint asks whether to fill transparent areas with the background color.
  - Color adjustments and filters leave transparent pixels alone; deformations move them along.
- **TIFF** support:
  - Opens uncompressed, LZW, Deflate and PackBits TIFFs (with predictor, tiles or separate planes), 1–16 bits per channel, palette, greyscale, RGB and CMYK, with alpha channel. Multi-page files open their first page.
  - Saves LZW-compressed TIFFs (palette, greyscale, RGB, or RGB with alpha).
  - JPEG and fax (CCITT) compressed TIFFs are not supported yet.
- **Recent files** at the bottom of the File menu (0–9 entries, set in *File > Preferences*).
  - Chrome and Edge reopen the real file after asking for permission; Firefox keeps a copy of the file in the browser storage.
- Palette images are now saved as palette PNGs, which keeps the palette and makes the files smaller.
- Drag & drop in Chrome/Edge remembers the file, so *File > Save* writes back to it.

## 1.0 – 2026-12-12

- First release: menus, toolbar, tool palette, control palette and color palette in the layout of Paint Shop Pro 4.12.
- 16 tools, filters, deformations, color functions, masks, selections, screen capture, browse and batch conversion.
- Installable as a web app (PWA) and usable offline.
