# Changelog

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
