'use strict';
// ---------------------------------------------------------------- Dateien öffnen/speichern, Durchsuchen, Stapel, Drucken, Aufnahme
const IMG_EXT = ['png', 'jpg', 'jpeg', 'jfif', 'gif', 'bmp', 'webp', 'tga', 'pcx', 'ico', 'svg', 'avif'];
const SAVE_TYPES = [
  ['png', 'PNG – Portable Network Graphics|PNG – Portable Network Graphics', 'image/png'],
  ['jpg', 'JPEG – JFIF|JPEG – JFIF', 'image/jpeg'],
  ['gif', 'GIF – CompuServe|GIF – CompuServe', 'image/gif'],
  ['bmp', 'BMP – Windows-Bitmap|BMP – Windows Bitmap', 'image/bmp'],
  ['webp', 'WebP|WebP', 'image/webp'],
  ['tga', 'TGA – Truevision Targa|TGA – Truevision Targa', 'image/x-tga'],
  ['pcx', 'PCX – Zsoft Paintbrush|PCX – Zsoft Paintbrush', 'image/x-pcx'],
];
const hasFSA = () => typeof window.showOpenFilePicker === 'function';
const extOf = n => { const m = /\.([^.\/]+)$/.exec(String(n)); return m ? m[1].toLowerCase() : ''; };
const baseName = n => String(n).replace(/\.[^.]+$/, '');
const normExt = e => (e === 'jpeg' || e === 'jfif') ? 'jpg' : e;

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
  for (const f of await pickFiles(IMG_EXT.map(e => '.' + e).join(',') + ',image/*', true)) await openFile(f, null);
}
async function openFile(file, handle) {
  try {
    const img = await app.busy(() => blobToImageData(file, file.name));
    const ext = extOf(file.name);
    const doc = new ImageDoc(img.width, img.height, { img, name: file.name, handle, fileName: file.name, fileType: ext, fileSize: file.size, fileDate: file.lastModified });
    if (['gif', 'pcx', 'bmp', 'png', 'tga'].includes(ext)) {
      const pal = exactPalette(img.data, 256);
      if (pal) { doc.palette = pal; doc.depth = pal.length <= 2 ? 1 : pal.length <= 16 ? 4 : 8; }
    }
    app.addDoc(doc);
    return doc;
  } catch (e) {
    msgbox(T('Die Datei konnte nicht geöffnet werden:|Could not open the file:') + '\n' + file.name + '\n\n' + e.message, { icon: 'error' });
  }
}
async function encodeDoc(doc, ext, q) {
  const img = doc.composite();
  switch (normExt(ext)) {
    case 'jpg': return imageDataToBlob(img, 'image/jpeg', q / 100);
    case 'webp': return imageDataToBlob(img, 'image/webp', q / 100);
    case 'bmp': return encodeBMP(img);
    case 'tga': return encodeTGA(img);
    case 'pcx': return encodePCX(img);
    case 'gif': {
      const exact = exactPalette(img.data, 256);
      const pal = exact || (doc.palette && [1, 4, 8, 'gray'].includes(doc.depth) ? doc.palette : medianCut(img.data, 256));
      const m = mapToPalette(img, pal, exact ? 'none' : 'fs');
      return encodeGIF(img.width, img.height, m.idx, pal);
    }
    default: return imageDataToBlob(img, 'image/png');
  }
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
      const q = app.prefs.jpegQ; blob = await app.busy(() => encodeDoc(doc, ext, q));
      await writeHandle(doc.handle, blob); name = doc.handle.name; handle = doc.handle;
    } else if (mode === 'save' && !hasFSA()) {
      blob = await app.busy(() => encodeDoc(doc, ext, app.prefs.jpegQ)); name = doc.fileName; downloadBlob(blob, name);
    } else if (hasFSA()) {
      const first = SAVE_TYPES.find(t => t[0] === ext), types = [first, ...SAVE_TYPES.filter(t => t !== first)];
      try {
        handle = await window.showSaveFilePicker({ suggestedName: baseName(doc.fileName || doc.name) + '.' + ext,
          types: types.map(([e, l, m]) => ({ description: T(l), accept: { [m]: e === 'jpg' ? ['.jpg', '.jpeg'] : ['.' + e] } })) });
      } catch (e) { if (e.name === 'AbortError') return false; throw e; }
      ext = normExt(extOf(handle.name)) || ext; if (!SAVE_TYPES.some(t => t[0] === ext)) ext = 'png';
      const q = await askQuality(ext); if (q === null) return false;
      blob = await app.busy(() => encodeDoc(doc, ext, q)); await writeHandle(handle, blob); name = handle.name;
    } else {
      const r = await dlgSaveAs(doc, ext); if (!r) return false; ext = r.ext;
      const q = await askQuality(ext); if (q === null) return false;
      blob = await app.busy(() => encodeDoc(doc, ext, q)); name = r.name; downloadBlob(blob, name);
    }
    if (mode !== 'copy') {
      doc.fileName = name; doc.name = name; doc.fileType = ext; doc.fileSize = blob.size; doc.fileDate = Date.now();
      if (handle) doc.handle = handle;
      doc.setDirty(false); doc.views.forEach(v => v.updateTitle());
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
async function loadImageFile() { const [f] = await pickFiles('image/*,.tga,.pcx'); if (!f) return null; try { return await blobToImageData(f, f.name); } catch (e) { msgbox(e.message, { icon: 'error' }); return null; } }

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
      const bmp = ext === 'tga' || ext === 'pcx' ? canvasFromImageData(await blobToImageData(f, en.name)) : await createImageBitmap(f);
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
    fGroup('Quelldateien|Source files', list, h('button', { class: 'btn raised', html: accHTML(T('Dateien &auswählen...|&Select files...')), onclick: async () => { files = files.concat(await pickFiles('image/*,.tga,.pcx', true)); render(); } })),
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
        const img = await blobToImageData(f, f.name), fake = { composite: () => img, palette: null, depth: 24 };
        const blob = await encodeDoc(fake, v.fmt, v.q), name = baseName(f.name) + '.' + v.fmt;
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
  const im = h('img', { src: canvasFromImageData(doc.composite()).toDataURL('image/png'), alt: '' }); pa.append(im);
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
    const mapped = mapToPalette(doc.composite(), pal, v.red);
    doc.transform(T('Palette laden|Load Palette'), (im, isMask) => isMask ? im : mapped.out, true, d => { d.palette = pal; d.depth = pal.length <= 2 ? 1 : pal.length <= 16 ? 4 : 8; });
  });
}
async function savePalette() {
  const doc = app.doc; if (!doc) return;
  const pal = doc.palette && doc.depth !== 24 ? doc.palette : medianCut(doc.composite().data, 256);
  await saveBlobAs(new Blob([palToJASC(pal)], { type: 'text/plain' }), baseName(doc.name) + '.pal', 'text/plain', 'pal');
}
