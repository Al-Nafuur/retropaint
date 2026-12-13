'use strict';
// ---------------------------------------------------------------- Dateien öffnen/speichern, Durchsuchen, Stapel, Drucken, Aufnahme
const IMG_EXT = ['png', 'jpg', 'jpeg', 'jfif', 'gif', 'bmp', 'webp', 'tga', 'pcx', 'tif', 'tiff', 'ico', 'svg', 'avif'];
const ACCEPT_IMG = 'image/*,' + IMG_EXT.map(e => '.' + e).join(',');
const OWN_DECODE = ['tga', 'pcx', 'tif', 'tiff'];             // Formate, die der Browser selbst nicht lesen kann
const PAL_EXT = ['gif', 'pcx', 'bmp', 'png', 'tga', 'tif', 'tiff', 'ico']; // bei ≤ 256 Farben als Palettenbild öffnen
const TRANS_TYPES = ['png', 'gif', 'tif', 'webp'];             // Formate, die Transparenz speichern
const SAVE_TYPES = [
  ['png', 'PNG – Portable Network Graphics|PNG – Portable Network Graphics', 'image/png'],
  ['jpg', 'JPEG – JFIF|JPEG – JFIF', 'image/jpeg'],
  ['gif', 'GIF – CompuServe|GIF – CompuServe', 'image/gif'],
  ['bmp', 'BMP – Windows-Bitmap|BMP – Windows Bitmap', 'image/bmp'],
  ['webp', 'WebP|WebP', 'image/webp'],
  ['tga', 'TGA – Truevision Targa|TGA – Truevision Targa', 'image/x-tga'],
  ['pcx', 'PCX – Zsoft Paintbrush|PCX – Zsoft Paintbrush', 'image/x-pcx'],
  ['tif', 'TIFF – Tagged Image File Format|TIFF – Tagged Image File Format', 'image/tiff'],
];
const extList = e => e === 'jpg' ? ['.jpg', '.jpeg'] : e === 'tif' ? ['.tif', '.tiff'] : ['.' + e];
const hasFSA = () => typeof window.showOpenFilePicker === 'function';
const extOf = n => { const m = /\.([^.\/]+)$/.exec(String(n)); return m ? m[1].toLowerCase() : ''; };
const baseName = n => String(n).replace(/\.[^.]+$/, '');
const normExt = e => (e === 'jpeg' || e === 'jfif') ? 'jpg' : e === 'tiff' ? 'tif' : e;

function pickFiles(accept, multiple = false, dir = false) {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
    if (dir) inp.webkitdirectory = true;
    inp.addEventListener('change', () => { res([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { res([]); inp.remove(); });
    document.body.append(inp); inp.click();
  });
}
async function writeHandle(hd, blob) { const w = await hd.createWritable(); await w.write(blob); await w.close(); }
function exactPalette(data, n) {
  const m = new Map();
  for (let i = 0; i < data.length; i += 4) { const k = data[i] << 16 | data[i + 1] << 8 | data[i + 2]; if (!m.has(k)) { m.set(k, 1); if (m.size > n) return null; } }
  return [...m.keys()].map(k => [k >> 16 & 255, k >> 8 & 255, k & 255]);
}

async function openFiles() {
  if (hasFSA()) {
    try {
      const hs = await window.showOpenFilePicker({ multiple: true, types: [{ description: T('Bilddateien|Image files'), accept: { 'image/*': IMG_EXT.map(e => '.' + e) } }] });
      for (const hd of hs) await openFile(await hd.getFile(), hd);
      return;
    } catch (e) { if (e.name === 'AbortError') return; console.warn(e); }
  }
  for (const f of await pickFiles(ACCEPT_IMG, true)) await openFile(f, null);
}
// Bilddatei lesen: deckendes Bild, ggf. Palette und transparente Farbe (aus dem Alphakanal)
async function readImageFile(file) {
  const raw = await blobToImageData(file, file.name, true), { img, key, semi } = importAlpha(raw), ext = extOf(file.name);
  let palette = null, depth = 24;
  if (PAL_EXT.includes(ext)) { const pal = exactPalette(img.data, 256); if (pal) { palette = pal; depth = pal.length <= 2 ? 1 : pal.length <= 16 ? 4 : 8; } }
  return { img, palette, depth, trans: key, semi };
}
async function openFile(file, handle) {
  try {
    document.body.classList.add('busy'); await sleep(0);
    let r; try { r = await readImageFile(file); } finally { document.body.classList.remove('busy'); }
    const doc = new ImageDoc(r.img.width, r.img.height, { img: r.img, name: file.name, handle, fileName: file.name, fileType: extOf(file.name), fileSize: file.size, fileDate: file.lastModified,
      palette: r.palette, depth: r.depth, trans: r.trans });
    app.addDoc(doc);
    if (r.semi) app.hint(T('Halbtransparente Pixel wurden umgewandelt: unter 50 % Deckkraft transparent, sonst auf Weiß verrechnet.|Semi-transparent pixels were converted: below 50% opacity they are transparent, otherwise blended onto white.'));
    await addRecent(file, handle);
    return doc;
  } catch (e) {
    msgbox(T('Die Datei konnte nicht geöffnet werden:|Could not open the file:') + '\n' + file.name + '\n\n' + e.message, { icon: 'error' });
  }
}
// opt.flatten: Farbe für transparente Pixel in Formaten ohne Transparenz (null = transparente Farbe selbst speichern)
async function encodeDoc(doc, ext, q, opt = {}) {
  let img = doc.composite(); const tr = doc.trans, w = img.width, hh = img.height;
  ext = normExt(ext);
  if (tr && opt.flatten && !TRANS_TYPES.includes(ext)) img = replaceColor(img, tr, opt.flatten);
  switch (ext) {
    case 'jpg': return imageDataToBlob(img, 'image/jpeg', q / 100);
    case 'webp': return imageDataToBlob(tr ? keyToAlpha(img, tr) : img, 'image/webp', q / 100);
    case 'bmp': return encodeBMP(img);
    case 'tga': return encodeTGA(img);
    case 'pcx': return encodePCX(img);
    case 'gif': { const p = indexedFor(doc, img, 256); return encodeGIF(w, hh, p.idx, p.pal, p.trans); }
    case 'tif': {
      if (tr) return encodeTIFF(img, { key: tr });
      if (doc.depth === 'gray' && isGrayImage(img)) return encodeTIFF(img, { gray: true });
      const p = isPaletted(doc) ? indexedFor(doc, img, 256, true) : null;
      return encodeTIFF(img, p ? { pal: p.pal, idx: p.idx } : {});
    }
    default: {
      if ((tr || isPaletted(doc)) && typeof CompressionStream === 'function') {
        const p = indexedFor(doc, img, 256, true);
        return encodePNG(w, hh, p || { img, key: tr });
      }
      return imageDataToBlob(tr ? keyToAlpha(img, tr) : img, 'image/png');
    }
  }
}
function replaceColor(img, from, to) {
  const out = cloneImageData(img), d = out.data, k = keyOf(from);
  for (let i = 0; i < d.length; i += 4) if ((d[i] << 16 | d[i + 1] << 8 | d[i + 2]) === k) { d[i] = to[0]; d[i + 1] = to[1]; d[i + 2] = to[2]; }
  return out;
}
function isGrayImage(img) { const d = img.data; for (let i = 0; i < d.length; i += 4) if (d[i] !== d[i + 1] || d[i] !== d[i + 2]) return false; return true; }
// Speichern in ein Format ohne Transparenz: transparente Bereiche füllen oder die transparente Farbe behalten?
async function askFlatten(doc, ext) {
  if (!doc.trans || TRANS_TYPES.includes(normExt(ext))) return null;
  if (doc._flatten !== undefined && sameColor(doc._flatten.key, doc.trans)) return doc._flatten.color;
  const sw = c => h('span', { class: 'colorchip', style: { background: cssColor(c) } });
  const body = h('div', { class: 'msg' }, h('div', { class: 'msg-icon question' }, '?'), h('div', { class: 'msg-text' },
    T(`Das Format ${ext.toUpperCase()} kann keine Transparenz speichern.\nWomit sollen die transparenten Bereiche gefüllt werden?|The ${ext.toUpperCase()} format cannot store transparency.\nWhat should the transparent areas be filled with?`),
    h('div', { class: 'hbox', style: { marginTop: '8px' } }, T('Hintergrundfarbe:|Background color:'), sw(app.bg), T('Transparente Farbe:|Transparent color:'), sw(doc.trans))));
  const r = await dialog({ title: T('Speichern|Save'), body, buttons: [{ id: 'fill', label: T('Mit &Hintergrundfarbe füllen|Fill with &background color'), def: true },
    { id: 'keep', label: T('Transparente &Farbe behalten|&Keep transparent color') }, { id: 'cancel', label: T('Abbrechen|Cancel') }] });
  if (r !== 'fill' && r !== 'keep') return undefined;
  doc._flatten = { key: doc.trans.slice(), color: r === 'fill' ? app.bg.slice() : null };
  return doc._flatten.color;
}
async function askQuality(ext) {
  ext = normExt(ext);
  if (ext !== 'jpg' && ext !== 'webp') return app.prefs.jpegQ;
  if (!app.prefs.askJpeg) return app.prefs.jpegQ;
  const v = { q: app.prefs.jpegQ };
  const r = await dialog({ title: T('Speicheroptionen|Save Options'), body: fGroup('Komprimierung|Compression', fNum(v, 'q', '&Qualität:|&Quality:', 1, 100), h('div', { class: 'small' }, T('1 = kleinste Datei, 100 = beste Qualität|1 = smallest file, 100 = best quality'))) });
  if (r !== 'ok') return null;
  app.prefs.jpegQ = v.q; app.savePrefs(); return v.q;
}
async function dlgSaveAs(doc, ext) {
  const v = { name: baseName(doc.fileName || doc.name), type: ext };
  const body = h('div', { class: 'vbox' }, fText(v, 'name', '&Dateiname:|File &name:', { width: 240 }), fSelect(v, 'type', 'Datei&typ:|Save as &type:', SAVE_TYPES.map(t => [t[0], t[1]]), null, { wide: true }),
    h('div', { class: 'small', style: { maxWidth: '360px' } }, T('Dieser Browser kann Dateien nicht direkt schreiben – das Bild wird in Ihren Download-Ordner gespeichert.|This browser cannot write files directly – the image is saved to your downloads folder.')));
  if (await dialog({ title: T('Speichern unter|Save As'), body }) !== 'ok' || !v.name.trim()) return null;
  return { name: baseName(v.name.trim()) + '.' + v.type, ext: v.type };
}
async function saveDoc(doc, mode = 'save') {
  if (!doc) return false;
  let ext = normExt(extOf(doc.fileName || ''));
  if (!SAVE_TYPES.some(t => t[0] === ext)) ext = 'png';
  try {
    if (mode === 'save' && !doc.fileName) mode = 'as';
    let blob, name, handle = null;
    if (mode === 'save' && doc.handle && doc.handle.createWritable && SAVE_TYPES.some(t => t[0] === normExt(extOf(doc.handle.name)))) {
      const fl = await askFlatten(doc, ext); if (fl === undefined) return false;
      const q = app.prefs.jpegQ; blob = await app.busy(() => encodeDoc(doc, ext, q, { flatten: fl }));
      await writeHandle(doc.handle, blob); name = doc.handle.name; handle = doc.handle;
    } else if (mode === 'save' && !hasFSA()) {
      const fl = await askFlatten(doc, ext); if (fl === undefined) return false;
      blob = await app.busy(() => encodeDoc(doc, ext, app.prefs.jpegQ, { flatten: fl })); name = doc.fileName; downloadBlob(blob, name);
    } else if (hasFSA()) {
      const first = SAVE_TYPES.find(t => t[0] === ext), types = [first, ...SAVE_TYPES.filter(t => t !== first)];
      try {
        handle = await window.showSaveFilePicker({ suggestedName: baseName(doc.fileName || doc.name) + '.' + ext,
          types: types.map(([e, l, m]) => ({ description: T(l), accept: { [m]: extList(e) } })) });
      } catch (e) { if (e.name === 'AbortError') return false; throw e; }
      ext = normExt(extOf(handle.name)) || ext; if (!SAVE_TYPES.some(t => t[0] === ext)) ext = 'png';
      const fl = await askFlatten(doc, ext); if (fl === undefined) return false;
      const q = await askQuality(ext); if (q === null) return false;
      blob = await app.busy(() => encodeDoc(doc, ext, q, { flatten: fl })); await writeHandle(handle, blob); name = handle.name;
    } else {
      const r = await dlgSaveAs(doc, ext); if (!r) return false; ext = r.ext;
      const fl = await askFlatten(doc, ext); if (fl === undefined) return false;
      const q = await askQuality(ext); if (q === null) return false;
      blob = await app.busy(() => encodeDoc(doc, ext, q, { flatten: fl })); name = r.name; downloadBlob(blob, name);
    }
    if (mode !== 'copy') {
      doc.fileName = name; doc.name = name; doc.fileType = ext; doc.fileSize = blob.size; doc.fileDate = Date.now();
      if (handle) doc.handle = handle;
      doc.setDirty(false); doc.views.forEach(v => v.updateTitle());
      await addRecent(new File([blob], name, { type: blob.type, lastModified: Date.now() }), handle);
    }
    app.hint(T('Gespeichert: |Saved: ') + name);
    return true;
  } catch (e) {
    console.error(e); msgbox(T('Fehler beim Speichern:|Error while saving:') + '\n' + e.message, { icon: 'error' }); return false;
  }
}
async function saveBlobAs(blob, name, mime, ext) {
  if (typeof window.showSaveFilePicker === 'function') {
    try { const hd = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: ext.toUpperCase(), accept: { [mime]: ['.' + ext] } }] }); await writeHandle(hd, blob); return true; }
    catch (e) { if (e.name === 'AbortError') return false; console.warn(e); }
  }
  downloadBlob(blob, name); return true;
}
async function loadImageFile() { const [f] = await pickFiles(ACCEPT_IMG); if (!f) return null; try { return await blobToImageData(f, f.name); } catch (e) { msgbox(e.message, { icon: 'error' }); return null; } }

// ------------------------------------------------ Durchsuchen (Miniaturansichten)
async function browseFolder() {
  let entries = null, title = '';
  if (typeof window.showDirectoryPicker === 'function') {
    try {
      const dir = await window.showDirectoryPicker(); title = dir.name; entries = [];
      for await (const [name, hd] of dir.entries()) if (hd.kind === 'file' && IMG_EXT.includes(extOf(name))) entries.push({ name, get: () => hd.getFile(), handle: hd });
    } catch (e) { if (e.name === 'AbortError') return; console.warn(e); entries = null; }
  }
  if (!entries) {
    const files = await pickFiles('', true, true); if (!files.length) return;
    entries = files.filter(f => IMG_EXT.includes(extOf(f.name))).map(f => ({ name: f.name, get: async () => f, handle: null }));
    title = (files[0].webkitRelativePath || '').split('/')[0] || T('Dateien|Files');
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const ws = app.ws, win = new Win({ parent: ws, title: T('Durchsuchen – |Browse – ') + title, x: 20, y: 20, w: Math.min(620, ws.clientWidth - 40), h: Math.min(440, ws.clientHeight - 40), icon: 'browse', bodyClass: 'browsebody' });
  const grid = h('div', { class: 'thumbs' }); win.body.append(grid);
  if (!entries.length) grid.append(h('div', { style: { padding: '8px' } }, T('Keine Bilddateien gefunden.|No image files found.')));
  const cells = entries.map(en => {
    const cv = h('canvas', { width: 96, height: 96 });
    const cell = h('div', { class: 'thumb', 'data-tip': en.name }, h('div', { class: 'tframe sunken' }, cv), h('div', { class: 'tname' }, en.name));
    cell.addEventListener('click', () => { grid.querySelectorAll('.thumb.sel').forEach(x => x.classList.remove('sel')); cell.classList.add('sel'); app.hint(en.name + (en.info ? ' – ' + en.info : '')); });
    cell.addEventListener('dblclick', async () => openFile(await en.get(), en.handle));
    grid.append(cell); return cv;
  });
  for (let i = 0; i < entries.length; i++) {
    if (!win.el.isConnected) break;
    const en = entries[i];
    try {
      const f = await en.get(), ext = extOf(en.name);
      const bmp = OWN_DECODE.includes(ext) ? canvasFromImageData(await blobToImageData(f, en.name, true)) : await createImageBitmap(f);
      const g = cells[i].getContext('2d'), s = Math.min(96 / bmp.width, 96 / bmp.height, 1);
      g.drawImage(bmp, (96 - bmp.width * s) / 2, (96 - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
      en.info = `${bmp.width} x ${bmp.height}, ${fmtBytes(f.size)}`; cells[i].parentNode.parentNode.dataset.tip = `${en.name} – ${en.info}`;
    } catch (e) { /* nicht lesbar */ }
  }
}

// ------------------------------------------------ Stapelkonvertierung
async function batchConvert() {
  const v = { fmt: 'png', q: app.prefs.jpegQ }; let files = [];
  const list = h('div', { class: 'batchlist sunken' });
  const render = () => { list.innerHTML = ''; files.forEach(f => list.append(h('div', {}, f.name))); if (!files.length) list.append(h('div', { class: 'small' }, T('(keine Dateien ausgewählt)|(no files selected)'))); };
  render();
  const body = h('div', { class: 'vbox' },
    fGroup('Quelldateien|Source files', list, h('button', { class: 'btn raised', html: accHTML(T('Dateien &auswählen...|&Select files...')), onclick: async () => { files = files.concat(await pickFiles(ACCEPT_IMG, true)); render(); } })),
    fGroup('Ausgabe|Output', fSelect(v, 'fmt', '&Zielformat:|&Target format:', SAVE_TYPES.map(t => [t[0], t[1]]), null, { wide: true }), fNum(v, 'q', '&JPEG-Qualität:|&JPEG quality:', 1, 100)),
    h('div', { class: 'small', style: { maxWidth: '380px' } }, typeof window.showDirectoryPicker === 'function' ? T('Nach „OK“ wählen Sie den Zielordner.|After “OK” you choose the target folder.') : T('Die konvertierten Dateien werden in den Download-Ordner gespeichert.|Converted files are saved to the downloads folder.')));
  if (await dialog({ title: T('Stapelkonvertierung|Batch Conversion'), body, width: 420 }) !== 'ok' || !files.length) return;
  let dir = null;
  if (typeof window.showDirectoryPicker === 'function') { try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return; } }
  let ok = 0; const errs = [];
  await app.busy(async () => {
    for (const f of files) {
      try {
        app.hint(T('Konvertiere |Converting ') + f.name + ' ...');
        const r = await readImageFile(f), fake = { composite: () => r.img, palette: r.palette, depth: r.depth, trans: r.trans };
        const blob = await encodeDoc(fake, v.fmt, v.q, { flatten: [255, 255, 255] }), name = baseName(f.name) + '.' + v.fmt;
        if (dir) await writeHandle(await dir.getFileHandle(name, { create: true }), blob); else { downloadBlob(blob, name); await sleep(250); }
        ok++;
      } catch (e) { errs.push(f.name + ': ' + e.message); }
    }
  });
  app.hint('');
  msgbox(T(`${ok} von ${files.length} Dateien konvertiert.|${ok} of ${files.length} files converted.`) + (errs.length ? '\n\n' + errs.join('\n') : ''), { icon: errs.length ? 'warn' : 'info' });
}

// ------------------------------------------------ Drucken
async function printDoc(doc) {
  const pa = document.getElementById('printarea'); pa.innerHTML = '';
  const img = doc.trans ? keyToAlpha(doc.composite(), doc.trans) : doc.composite(); // Transparentes bleibt Papierweiß
  const im = h('img', { src: canvasFromImageData(img).toDataURL('image/png'), alt: '' }); pa.append(im);
  try { await im.decode(); } catch (e) {}
  window.print();
}

// ------------------------------------------------ Bildschirmaufnahme
async function captureScreen(kind) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { msgbox(T('Bildschirmaufnahmen werden von diesem Browser nicht unterstützt.|Screen capture is not supported by this browser.'), { icon: 'warn' }); return; }
  const cfg = app.prefs.capture; let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { cursor: cfg.cursor ? 'always' : 'never' }, audio: false, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' }); }
  catch (e) { if (e.name !== 'NotAllowedError' && e.name !== 'AbortError') msgbox(e.message, { icon: 'error' }); return; }
  try {
    for (let s = cfg.delay; s > 0; s--) { app.hint(T(`Aufnahme in ${s} s ...|Capturing in ${s} s ...`)); await sleep(1000); }
    const video = h('video', { muted: true, playsinline: true }); video.srcObject = stream; await video.play();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await sleep(200);
    const w = video.videoWidth, hh = video.videoHeight, c = newCanvas(w, hh), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(video, 0, 0);
    app.capN = (app.capN || 0) + 1;
    app.addDoc(new ImageDoc(w, hh, { img: g.getImageData(0, 0, w, hh), name: T('Aufnahme|Capture') + app.capN }));
    if (kind === 'area') { app.setTool('crop'); app.hint(T('Bereich aufziehen und doppelt hineinklicken, um zuzuschneiden|Drag the area and double-click inside to crop')); }
    else app.hint('');
  } finally { stream.getTracks().forEach(t => t.stop()); }
}

// ------------------------------------------------ Paletten-Dateien
function parsePalette(buf) {
  const u8 = new Uint8Array(buf), txt = new TextDecoder().decode(u8);
  let pal = [];
  if (txt.startsWith('RIFF') && txt.slice(8, 12) === 'PAL ') {
    const dv = new DataView(buf), n = dv.getUint16(22, true);
    for (let i = 0; i < n; i++) pal.push([u8[24 + i * 4], u8[25 + i * 4], u8[26 + i * 4]]);
  } else {
    const lines = txt.split(/\r?\n/).map(s => s.trim());
    const start = lines[0] === 'JASC-PAL' ? 3 : 0;
    for (const l of lines.slice(start)) { const m = /^(\d+)\s+(\d+)\s+(\d+)/.exec(l); if (m) pal.push([+m[1], +m[2], +m[3]].map(x => clamp(x, 0, 255))); }
  }
  return pal.slice(0, 256);
}
function palToJASC(pal) { return 'JASC-PAL\r\n0100\r\n' + pal.length + '\r\n' + pal.map(c => c.join(' ')).join('\r\n') + '\r\n'; }
async function loadPalette() {
  const doc = app.doc; if (!doc) return;
  const [f] = await pickFiles('.pal,.gpl,.txt'); if (!f) return;
  const pal = parsePalette(await f.arrayBuffer());
  if (pal.length < 2) { msgbox(T('Keine gültige Palette gefunden.|No valid palette found.'), { icon: 'warn' }); return; }
  const v = { red: 'nearest' };
  if (await dialog({ title: T('Palette laden|Load Palette'), body: h('div', { class: 'vbox' }, T(`Palette mit ${pal.length} Farben.|Palette with ${pal.length} colors.`), fGroup('Zuordnung|Mapping', fRadio(v, 'red', [['nearest', '&Nächste Farbe|&Nearest color'], ['fs', '&Fehlerverteilung|&Error diffusion']]))) }) !== 'ok') return;
  await app.busy(() => {
    const ki = doc.trans ? pal.findIndex(c => sameColor(c, doc.trans)) : -1;
    const mapped = mapToPalette(doc.composite(), pal, v.red, ki >= 0 ? keyOf(doc.trans) : -1, ki);
    doc.transform(T('Palette laden|Load Palette'), (im, isMask) => isMask ? im : mapped.out, true, d => { d.palette = pal; d.depth = pal.length <= 2 ? 1 : pal.length <= 16 ? 4 : 8; if (ki < 0) d.trans = null; });
  });
}
async function savePalette() {
  const doc = app.doc; if (!doc) return;
  const pal = doc.palette && doc.depth !== 24 ? doc.palette : medianCut(doc.composite().data, 256);
  await saveBlobAs(new Blob([palToJASC(pal)], { type: 'text/plain' }), baseName(doc.name) + '.pal', 'text/plain', 'pal');
}

// ------------------------------------------------ Zuletzt geöffnete Dateien (Liste im File-Menü)
// Chrome/Edge merken sich das Datei-Handle und öffnen nach Rückfrage die echte Datei.
// Ohne Handle (Firefox, Ziehen & Ablegen ohne Handle) wird eine Kopie der Datei im Browser-Speicher abgelegt.
const RECENT_MAX_BYTES = 64 * 1048576;
let _recentDB = null;
function idbReq(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function recentStore(mode) {
  if (!_recentDB) _recentDB = new Promise((res, rej) => {
    const r = indexedDB.open('retropaint', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('recent', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return _recentDB.then(db => db.transaction('recent', mode).objectStore('recent'));
}
async function loadRecent() {
  try {
    const all = await idbReq((await recentStore('readonly')).getAll());
    // Einträge, die während des Ladens schon dazukamen, bleiben vorn
    const added = app.recent, loaded = all.sort((a, b) => b.time - a.time).map(e => ({ id: e.id, name: e.name, handle: e.handle || null }));
    app.recent = [...added, ...loaded.filter(e => !added.some(a => a.id === e.id || (a.name === e.name && !a.handle && !e.handle)))];
    trimRecent();
  } catch (e) { console.warn('Zuletzt geöffnet:', e); }
}
async function addRecent(file, handle) {
  try {
    const max = app.prefs.recentCount | 0; if (max <= 0 || !file) return;
    const name = (handle && handle.name) || file.name;
    const e = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, time: Date.now() };
    if (handle && handle.kind === 'file') e.handle = handle;
    else if (file.size <= RECENT_MAX_BYTES) e.blob = file;
    else return;
    const drop = [];
    for (const r of app.recent) {
      if (r.name !== name) continue;
      let same = true;
      if (r.handle && e.handle) { try { same = await r.handle.isSameEntry(e.handle); } catch (x) { same = false; } }
      if (same) drop.push(r.id);
    }
    app.recent = [{ id: e.id, name, handle: e.handle || null }, ...app.recent.filter(r => !drop.includes(r.id))];
    const st = await recentStore('readwrite'); st.put(e); for (const id of drop) st.delete(id);
    trimRecent();
  } catch (x) { console.warn('Zuletzt geöffnet:', x); }
}
async function trimRecent() {
  const max = Math.max(0, app.prefs.recentCount | 0), gone = app.recent.slice(max);
  if (!gone.length) return;
  app.recent = app.recent.slice(0, max);
  try { const st = await recentStore('readwrite'); for (const r of gone) st.delete(r.id); } catch (x) { console.warn(x); }
}
async function removeRecent(id) {
  app.recent = app.recent.filter(r => r.id !== id);
  try { (await recentStore('readwrite')).delete(id); } catch (x) { console.warn(x); }
}
async function openRecent(r) {
  try {
    if (r.handle) {
      let p = await r.handle.queryPermission({ mode: 'read' });
      if (p !== 'granted') p = await r.handle.requestPermission({ mode: 'read' });
      if (p !== 'granted') return;
      return await openFile(await r.handle.getFile(), r.handle);
    }
    const e = await idbReq((await recentStore('readonly')).get(r.id));
    if (!e || !e.blob) throw new Error('missing');
    return await openFile(new File([e.blob], r.name, { type: e.blob.type, lastModified: e.blob.lastModified || e.time }), null);
  } catch (x) {
    if (x && x.name === 'AbortError') return;
    console.warn(x);
    if (await confirmBox(T(`„${r.name}“ konnte nicht geöffnet werden (verschoben, umbenannt oder gelöscht?).\n\nAus der Liste entfernen?|“${r.name}” could not be opened (moved, renamed or deleted?).\n\nRemove it from the list?`))) removeRecent(r.id);
  }
}
function recentMenuItems() {
  const list = app.recent.slice(0, Math.max(0, app.prefs.recentCount | 0));
  if (!list.length) return [];
  return [...list.map((r, i) => { const l = `&${i + 1} ${r.name.replace(/&/g, '')}`; return { label: l, lbl: () => l, run: () => openRecent(r) }; }), '-'];
}
