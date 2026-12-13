'use strict';
// ---------------------------------------------------------------- Geometrie
function flipImg(img, vertical) {
  const { width: w, height: hh, data: s } = img, out = new ImageData(w, hh), o = new Uint32Array(out.data.buffer), u = new Uint32Array(s.buffer, s.byteOffset, w * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) o[y * w + x] = vertical ? u[(hh - 1 - y) * w + x] : u[y * w + w - 1 - x];
  return out;
}
function rotate90(img, cw) {
  const { width: w, height: hh, data: s } = img, out = new ImageData(hh, w), o = new Uint32Array(out.data.buffer), u = new Uint32Array(s.buffer, s.byteOffset, w * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { if (cw) o[x * hh + (hh - 1 - y)] = u[y * w + x]; else o[(w - 1 - x) * hh + y] = u[y * w + x]; }
  return out;
}
function rotateImg(img, deg, fill) {
  deg = ((deg % 360) + 360) % 360;
  if (deg === 0) return img;
  if (deg === 90) return rotate90(img, true);
  if (deg === 270) return rotate90(img, false);
  if (deg === 180) return flipImg(flipImg(img, true), false);
  const a = deg * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const nw = Math.round(img.width * c + img.height * s), nh = Math.round(img.width * s + img.height * c);
  const cv = newCanvas(nw, nh), g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = cssColor(fill); g.fillRect(0, 0, nw, nh);
  g.translate(nw / 2, nh / 2); g.rotate(a); g.imageSmoothingQuality = 'high'; g.drawImage(canvasFromImageData(img), -img.width / 2, -img.height / 2);
  return g.getImageData(0, 0, nw, nh);
}
function resizeImg(img, w, hh, type) {
  if (type === 'pixel') {
    const out = new ImageData(w, hh), o = new Uint32Array(out.data.buffer), u = new Uint32Array(img.data.buffer, img.data.byteOffset, img.width * img.height);
    for (let y = 0; y < hh; y++) { const sy = Math.min(img.height - 1, Math.floor((y + 0.5) * img.height / hh)); for (let x = 0; x < w; x++) o[y * w + x] = u[sy * img.width + Math.min(img.width - 1, Math.floor((x + 0.5) * img.width / w))]; }
    return out;
  }
  let src = canvasFromImageData(img), cw = img.width, ch = img.height;
  // schrittweise verkleinern für bessere Qualität
  while (cw / 2 >= w && ch / 2 >= hh) { const n = newCanvas(cw / 2, ch / 2), g = n.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, cw / 2 | 0, ch / 2 | 0); src = n; cw = cw / 2 | 0; ch = ch / 2 | 0; }
  const c = newCanvas(w, hh), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = type === 'bilinear' ? 'low' : 'high';
  g.drawImage(src, 0, 0, cw, ch, 0, 0, w, hh);
  const out = g.getImageData(0, 0, w, hh); for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  return out;
}
function addBordersImg(img, t, b, l, r, col) {
  const w = img.width + l + r, hh = img.height + t + b, out = new ImageData(w, hh); fillRGBA(out.data, col);
  for (let y = 0; y < img.height; y++) out.data.set(img.data.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((y + t) * w + l) * 4);
  return out;
}

// ---------------------------------------------------------------- Effekt-Dialog mit Vorschau (Proof)
function previewSource(doc, mode) {
  const r = doc.effectRect(); if (!r) return null; const S = 120;
  if (mode === 'scale') {
    const sc = Math.min(1, S / r.w, S / r.h), w = Math.max(1, Math.round(r.w * sc)), hh = Math.max(1, Math.round(r.h * sc));
    const full = canvasFromImageData(new ImageData(cropBuf(doc.before, doc.w, r.x, r.y, r.w, r.h), r.w, r.h));
    const c = newCanvas(w, hh), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, w, hh);
    return { img: g.getImageData(0, 0, w, hh), scale: sc };
  }
  const w = Math.min(S, r.w), hh = Math.min(S, r.h), x = r.x + ((r.w - w) >> 1), y = r.y + ((r.h - hh) >> 1);
  return { img: new ImageData(cropBuf(doc.before, doc.w, x, y, w, hh), w, hh), scale: 1 };
}
function previewPair(doc, mode) {
  const src = previewSource(doc, mode);
  const before = h('canvas', { class: 'pv sunken', width: 120, height: 120 }), after = h('canvas', { class: 'pv sunken', width: 120, height: 120 });
  const put = (cv, img) => { const g = cv.getContext('2d'); g.fillStyle = cssVar('--desk', '#ababab'); g.fillRect(0, 0, 120, 120); if (img) g.putImageData(img, (120 - img.width) >> 1, (120 - img.height) >> 1); };
  put(before, src && src.img);
  return {
    el: h('div', { class: 'hbox previews' }, h('div', { class: 'vbox center' }, before, T('Vorher|Before')), h('div', { class: 'vbox center' }, after, T('Nachher|After'))),
    update(fx) { if (!src) return; try { put(after, fx(src.img, src.scale)); } catch (e) { console.error(e); } }
  };
}
function previewBox(doc, mode) {
  const src = previewSource(doc, mode);
  const cv = h('canvas', { class: 'pvbox sunken', width: 150, height: 120 });
  const put = img => { const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 150, 120); if (img) g.putImageData(img, (150 - img.width) >> 1, (120 - img.height) >> 1); };
  put(src && src.img);
  return { el: cv, update(fx) { if (!src) return; try { put(fx(src.img, src.scale)); } catch (e) { console.error(e); } } };
}
const FX_HELP = 'Werte ändern – das kleine Bild zeigt sofort das Ergebnis. „Preview“ zeigt die Wirkung im Bild selbst. OK übernimmt die Änderung, Cancel verwirft sie.|Change the values – the small picture shows the result immediately. “Preview” shows the effect in the image itself. OK applies the change, Cancel discards it.';
async function effectDialog(o) {
  const doc = app.doc; if (!doc) return;
  const key = o.key || o.title;
  const p = Object.assign(schemaDefaults(o.schema), app.fxParams[key] || {}, o.params || {});
  const label = o.label || o.title, padOf = () => typeof o.pad === 'function' ? o.pad(p) : (o.pad || 0);
  doc.begin(label); const tx = doc._tx;
  let lastProof = null, timer = 0;
  const proof = () => { if (doc._tx !== tx) return; const sig = JSON.stringify(p); if (sig === lastProof) return; lastProof = sig; app.busySync(() => doc.applyEffect(s => o.fx(s, p), padOf(), o.keepTrans !== false)); };
  const pv = previewBox(doc, o.preview || 'scale');
  const pvFx = (img, sc) => o.fx(img, o.scaleParams && sc !== 1 ? o.scaleParams(p, sc) : p);
  const changed = () => { clearTimeout(timer); timer = setTimeout(() => pv.update(pvFx), 60); };
  const fields = o.build ? o.build(p, changed) : fSchema(p, o.schema || [], changed, { stack: true, width: 50 });
  const prevBtn = h('button', { class: 'btn raised', html: accHTML(T('&Vorschau|Pre&view')), 'data-tip': T('Wirkung im Bild anzeigen|Show the effect in the image'), onclick: () => proof() });
  pv.update(pvFx);
  const body = h('div', { class: 'hbox top fxdlg' }, h('div', { class: 'vbox fxfields' }, ...[].concat(fields)), o.noPreview ? null : h('div', { class: 'vbox fxprev' }, prevBtn, pv.el));
  const r = await dialog({ title: o.title, body, help: T(o.help || FX_HELP), width: o.width });
  clearTimeout(timer);
  if (doc._tx !== tx) return;
  if (r === 'ok') {
    proof(); doc.end(); app.fxParams[key] = { ...p };
    const pp = { ...p }; app.setLastFx(label, () => app.applyNow(label, s => o.fx(s, pp), typeof o.pad === 'function' ? o.pad(pp) : (o.pad || 0), o.keepTrans !== false));
  } else doc.cancel();
}
function runFilter(id, ask = true) {
  const F = FILTERS[id];
  if (F.p && ask) return effectDialog({ title: T(F.n), key: 'f_' + id, schema: F.p, fx: F.f, pad: F.pad, preview: 'crop' });
  const p = Object.assign(schemaDefaults(F.p), app.fxParams['f_' + id] || {});
  app.applyNow(T(F.n), s => F.f(s, p), typeof F.pad === 'function' ? F.pad(p) : (F.pad || 0));
}
function deformFx(D) { return D.fx || ((s, p) => deformImg(s, D.map(p), app.doc && app.doc.maskEdit ? grayOf(app.bg) : app.bg, D.edge || 'bg')); }
function deformScale(p, sc) { const q = { ...p }; for (const k of ['amp', 'wave', 'ha', 'hw', 'va', 'vw']) if (k in q) q[k] = Math.max(k.endsWith('w') || k === 'wave' ? 2 : 0, q[k] * sc); return q; }
function runDeform(id, ask = true) {
  const D = DEFORMS[id], fx = deformFx(D);
  if (D.p.length && ask) return effectDialog({ title: T(D.n), key: 'd_' + id, schema: D.p, fx, preview: 'scale', scaleParams: deformScale, keepTrans: false });
  const p = Object.assign(schemaDefaults(D.p), app.fxParams['d_' + id] || {});
  app.applyNow(T(D.n), s => fx(s, p), 0, false);
}
async function browserDialog(kind) {
  const doc = app.doc; if (!doc) return;
  const reg = kind === 'filter' ? FILTERS : DEFORMS, ids = Object.keys(reg);
  const list = h('select', { class: 'inp sunken listbox', size: 14 });
  for (const id of ids) list.append(h('option', { value: id }, T(reg[id].n)));
  list.value = app.lastBrowse[kind] || ids[0];
  doc.begin('browse'); const tx = doc._tx;
  const pv = previewPair(doc, kind === 'filter' ? 'crop' : 'scale');
  const upd = () => {
    const id = list.value, R = reg[id], p = Object.assign(schemaDefaults(R.p), app.fxParams[(kind === 'filter' ? 'f_' : 'd_') + id] || {});
    pv.update((img, sc) => kind === 'filter' ? R.f(img, p) : deformFx(R)(img, sc !== 1 ? deformScale(p, sc) : p));
  };
  list.addEventListener('change', upd); list.addEventListener('dblclick', () => list.closest('.modal').closeDialog('ok'));
  upd();
  const r = await dialog({ title: kind === 'filter' ? T('Filterbrowser|Filter Browser') : T('Verformungsbrowser|Deformation Browser'),
    body: h('div', { class: 'hbox top' }, h('div', { class: 'vbox' }, T('Filter:|Filters:'), list), pv.el), side: false });
  if (doc._tx === tx) doc.cancel();
  if (r === 'ok') { app.lastBrowse[kind] = list.value; if (kind === 'filter') runFilter(list.value); else runDeform(list.value); }
}

// ---------------------------------------------------------------- Farbanpassungen
const ADJUST = {
  bc: { t: 'Helligkeit/Kontrast|Brightness/Contrast', s: [{ k: 'b', l: '% &Helligkeit:|% &Brightness:', min: -100, max: 100, def: 0 }, { k: 'c', l: '% &Kontrast:|% &Contrast:', min: -100, max: 100, def: 0 }], f: (s, p) => brightContrastImg(s, p.b, p.c) },
  gamma: { t: 'Gammakorrektur|Gamma Correction', f: (s, p) => gammaImg(s, p.r, p.g, p.b), s: [{ k: 'r', def: 1 }, { k: 'g', def: 1 }, { k: 'b', def: 1 }, { k: 'link', def: true }],
    build: (p, ch) => {
      const rows = {}; const set = (k, v) => { if (p.link) for (const c of ['r', 'g', 'b']) if (c !== k) rows[c].setValue(v); ch(); };
      for (const [k, l] of [['r', '&Rot:|&Red:'], ['g', '&Grün:|&Green:'], ['b', '&Blau:|&Blue:']]) rows[k] = fNum(p, k, l, 0.1, 5, { step: 0.01, onchange: v => set(k, v), stack: true, width: 50 });
      return [rows.r, rows.g, rows.b, fCheck(p, 'link', '&Verknüpft|&Link', ch)];
    } },
  hms: { t: 'Lichter/Mitteltöne/Schatten|Highlight/Midtone/Shadow', s: [{ k: 'sh', l: '% &Schatten:|% &Shadow:', min: -100, max: 100, def: 0 }, { k: 'mid', l: '% &Mitteltöne:|% &Midtone:', min: -100, max: 100, def: 0 }, { k: 'hi', l: '% &Lichter:|% H&ighlight:', min: -100, max: 100, def: 0 }], f: (s, p) => hmsImg(s, p.sh, p.mid, p.hi) },
  hsl: { t: 'Farbton/Sättigung/Helligkeit|Hue/Saturation/Lightness', s: [{ k: 'h', l: '&Farbton (Grad):|&Hue (degrees):', min: -180, max: 180, def: 0 }, { k: 's', l: '% &Sättigung:|% &Saturation:', min: -100, max: 100, def: 0 }, { k: 'l', l: '% &Helligkeit:|% &Lightness:', min: -100, max: 100, def: 0 }], f: (s, p) => hslAdjustImg(s, p.h, p.s, p.l) },
  rgb: { t: 'Rot/Grün/Blau|Red/Green/Blue', s: [{ k: 'r', l: '% &Rot:|% &Red:', min: -100, max: 100, def: 0 }, { k: 'g', l: '% &Grün:|% &Green:', min: -100, max: 100, def: 0 }, { k: 'b', l: '% &Blau:|% &Blue:', min: -100, max: 100, def: 0 }], f: (s, p) => rgbAdjustImg(s, p.r, p.g, p.b) },
  colorize: { t: 'Kolorieren|Colorize', s: [{ k: 'hue', l: '&Farbton:|&Hue:', min: 0, max: 255, def: 30 }, { k: 'sat', l: '&Sättigung:|&Saturation:', min: 0, max: 255, def: 128 }], f: (s, p) => colorizeImg(s, p.hue, p.sat) },
  posterize: { t: 'Posterisieren|Posterize', s: [{ k: 'bits', l: '&Stufen (Bits):|&Levels (bits):', min: 1, max: 7, def: 3 }], f: (s, p) => posterizeImg(s, p.bits) },
  solarize: { t: 'Solarisieren|Solarize', s: [{ k: 'th', l: '&Schwellenwert:|&Threshold:', min: 0, max: 255, def: 128 }], f: (s, p) => solarizeImg(s, p.th) },
};
function runAdjust(id) { const A = ADJUST[id]; return effectDialog({ title: T(A.t), key: 'a_' + id, schema: A.s, fx: A.f, build: A.build }); }

// ---------------------------------------------------------------- Benutzerdefinierter Filter (5x5)
const USER_FILTER_DEFAULTS = [
  { name: 'Weichzeichnen 5x5|Blur 5x5', k: [0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 2, 4, 2, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0], div: 16, bias: 0 },
  { name: 'Relief|Relief', k: [0, 0, 0, 0, 0, 0, -2, -1, 0, 0, 0, -1, 1, 1, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0], div: 1, bias: 0 },
  { name: 'Kantenschärfe|Crisp Edges', k: [0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, -1, 5, -1, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0], div: 1, bias: 0 },
  { name: 'Leuchtende Kanten|Glowing Edges', k: [0, 0, 0, 0, 0, 0, -1, -1, -1, 0, 0, -1, 8, -1, 0, 0, -1, -1, -1, 0, 0, 0, 0, 0, 0], div: 1, bias: 0 },
];
function loadUserFilters() { try { const l = JSON.parse(localStorage.getItem('rp.userfilters')); if (Array.isArray(l) && l.length) return l; } catch (e) {} return USER_FILTER_DEFAULTS.map(f => ({ ...f, name: T(f.name), k: f.k.slice() })); }
function dlgUserFilter() {
  const list = loadUserFilters(); let idx = 0;
  const cur = { ...list[0], k: list[0].k.slice() };
  return effectDialog({ title: T('Benutzerdefinierte Filter|User Defined Filters'), key: 'userfilter', schema: [], width: 470,
    fx: s => convolve(s, cur.k, 5, cur.div || 1, cur.bias), pad: 2,
    build: (p, ch) => {
      const cells = cur.k.map((v, i) => { const inp = h('input', { type: 'number', class: 'inp sunken cell', value: v, min: -99, max: 99 }); inp.addEventListener('input', () => { cur.k[i] = +inp.value || 0; p._sig = cur.k.join(); ch(); }); return inp; });
      const grid = h('div', { class: 'ufgrid' }, cells);
      const divF = fNum(cur, 'div', '&Teiler:|&Division factor:', 1, 999, { slider: false, onchange: () => { p._sig = Math.random(); ch(); } });
      const biasF = fNum(cur, 'bias', '&Verschiebung:|&Bias:', -255, 255, { slider: false, onchange: () => { p._sig = Math.random(); ch(); } });
      const sel = h('select', { class: 'inp sunken' }); const fillSel = () => { sel.innerHTML = ''; list.forEach((f, i) => sel.append(h('option', { value: i }, f.name))); sel.value = idx; };
      fillSel();
      const load = () => { const f = list[idx]; cur.name = f.name; cur.k = f.k.slice(); cur.div = f.div; cur.bias = f.bias; cells.forEach((c, i) => c.value = cur.k[i]); divF.setValue(cur.div); biasF.setValue(cur.bias); p._sig = Math.random(); ch(); };
      sel.addEventListener('change', () => { idx = +sel.value; load(); });
      const save = () => { localStorage.setItem('rp.userfilters', JSON.stringify(list)); };
      const btn = (l, fn) => h('button', { class: 'btn raised', html: accHTML(T(l)), onclick: fn });
      return [h('div', { class: 'hbox' }, h('span', {}, T('Filter:|Filter:')), sel,
        btn('&Neu...|&New...', async () => { const o = { n: T('Neuer Filter|New filter') }; if (await dialog({ title: T('Filtername|Filter name'), body: fText(o, 'n', 'Name:|Name:', { width: 200 }) }) === 'ok') { list.push({ name: o.n, k: cur.k.slice(), div: cur.div, bias: cur.bias }); idx = list.length - 1; fillSel(); save(); } }),
        btn('&Speichern|&Save', () => { list[idx] = { name: list[idx].name, k: cur.k.slice(), div: cur.div, bias: cur.bias }; save(); }),
        btn('&Löschen|&Delete', () => { if (list.length < 2) return; list.splice(idx, 1); idx = 0; fillSel(); load(); save(); })),
        h('div', { class: 'hbox top' }, fGroup('Filtermatrix|Filter matrix', grid), h('div', { class: 'vbox' }, divF, biasF))];
    } });
}

// ---------------------------------------------------------------- Bild-Dialoge
async function dlgNew() {
  const v = Object.assign({ w: 640, h: 480, bg: 'white', type: 24 }, app.prefs.newImg || {});
  const mem = h('span'); const bpp = { 1: 1 / 8, 4: 1 / 2, gray: 1, 8: 1, 24: 3 };
  const upd = () => { mem.textContent = (v.w * v.h * bpp[v.type] / 1024).toFixed(1) + ' ' + T('KByte|KBytes'); };
  const body = fGroup('Eigenschaften des neuen Bildes|New image properties',
    h('div', { class: 'hbox' }, fNum(v, 'w', '&Breite:|&Width:', 1, 16000, { onchange: upd, width: 52 }), h('span', {}, 'x'), fNum(v, 'h', '&Höhe:|H&eight:', 1, 16000, { onchange: upd, width: 52 })),
    fSelect(v, 'bg', 'Hinter&grundfarbe:|&Background color:', [['bg', 'Hintergrundfarbe|Background Color'], ['fg', 'Vordergrundfarbe|Foreground Color'], ['white', 'Weiß|White'], ['black', 'Schwarz|Black'], ['red', 'Rot|Red'], ['green', 'Grün|Green'], ['blue', 'Blau|Blue']], null, { wide: true }),
    h('label', { class: 'fstack' }, h('span', { html: accHTML(T('Bild&typ:|&Image type:')) }), fSelect(v, 'type', null, [[1, '2 Farben (1 Bit)|2 Colors (1 Bit)'], [4, '16 Farben (4 Bit)|16 Colors (4 Bit)'], ['gray', '256 Graustufen (8 Bit)|Greyscale (8 Bit)'], [8, '256 Farben (8 Bit)|256 Colors (8 Bit)'], [24, '16,7 Millionen Farben (24 Bit)|16.7 Million Colors (24 Bit)']], upd).select),
    h('div', { class: 'center memreq' }, T('Speicherbedarf: |Memory Required: '), mem));
  body.classList.add('newimg');
  upd();
  if (await dialog({ title: T('Neues Bild|New Image'), body, help: T('Legen Sie Größe, Hintergrundfarbe und Farbtiefe des neuen Bildes fest.|Choose the size, background color and color depth of the new image.') }) !== 'ok') return;
  app.prefs.newImg = { ...v }; app.savePrefs();
  let c = { bg: app.bg, fg: app.fg, white: [255, 255, 255], black: [0, 0, 0], red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255] }[v.bg];
  const pal = { 1: [[0, 0, 0], [255, 255, 255]], 4: PAL_WIN16, gray: PAL_GRAY, 8: PAL_STANDARD }[v.type] || null;
  if (pal) { const id = new ImageData(1, 1); id.data.set([...c, 255]); c = pal[mapToPalette(id, pal).idx[0]]; }
  app.addDoc(new ImageDoc(v.w, v.h, { bg: c, depth: v.type, palette: pal }));
}
async function dlgResize(mode) {
  const doc = app.doc; if (!doc) return;
  const v = { by: 'pixel', w: doc.w, h: doc.h, pct: 100, keep: true, type: mode === 'resample' ? 'smart' : 'pixel' };
  let wF, hF; const ar = doc.w / doc.h;
  const sync = k => { if (!v.keep) return; if (k === 'w') hF.setValue(Math.max(1, Math.round(v.w / ar))); else wF.setValue(Math.max(1, Math.round(v.h * ar))); };
  let lock = false; const guard = fn => x => { if (lock) return; lock = true; fn(x); lock = false; };
  wF = fNum(v, 'w', '&Breite:|&Width:', 1, 16000, { slider: false, onchange: guard(() => sync('w')) });
  hF = fNum(v, 'h', '&Höhe:|&Height:', 1, 16000, { slider: false, onchange: guard(() => sync('h')) });
  const body = h('div', { class: 'vbox' },
    fRadio(v, 'by', [['pixel', '&Pixelgröße|&Pixel size'], ['pct', 'P&rozent des Originals|P&ercentage of original']]),
    fGroup('Größe|Size', h('div', { class: 'hbox' }, wF, hF), fNum(v, 'pct', '&Prozent:|P&ercent:', 1, 1000, { slider: false, suffix: '%' })),
    fCheck(v, 'keep', '&Seitenverhältnis beibehalten|&Maintain aspect ratio'),
    fSelect(v, 'type', '&Verfahren:|Resample &type:', [['smart', 'Optimal (bikubisch)|Smart (bicubic)'], ['bilinear', 'Bilinear|Bilinear'], ['pixel', 'Pixelwiederholung (Größe ändern)|Pixel resize']]),
    h('div', { class: 'small' }, T(`Aktuelle Größe: ${doc.w} x ${doc.h} Pixel|Current size: ${doc.w} x ${doc.h} pixels`)));
  if (await dialog({ title: mode === 'resample' ? T('Neu aufbauen|Resample') : T('Größe ändern|Resize'), body }) !== 'ok') return;
  let nw = v.w, nh = v.h; if (v.by === 'pct') { nw = Math.max(1, Math.round(doc.w * v.pct / 100)); nh = Math.max(1, Math.round(doc.h * v.pct / 100)); }
  if (nw * nh > 100e6) { msgbox(T('Das Bild wäre zu groß.|The image would be too large.'), { icon: 'warn' }); return; }
  await app.busy(() => doc.transform(mode === 'resample' ? T('Neu aufbauen|Resample') : T('Größe ändern|Resize'), (img, isMask) => resizeImg(img, nw, nh, isMask && v.type !== 'pixel' ? 'bilinear' : v.type)));
  app.fitAfterResize(doc);
}
async function dlgRotate() {
  const doc = app.doc; if (!doc) return;
  const v = Object.assign({ dir: 'right', deg: 90, free: 15 }, app.prefs.rotate || {});
  const body = h('div', { class: 'hbox top' },
    fGroup('Richtung|Direction', fRadio(v, 'dir', [['right', '&Rechts|&Right'], ['left', '&Links|&Left']])),
    fGroup('Grad|Degrees', fRadio(v, 'deg', [[90, '&90'], [180, '&180'], [270, '&270'], ['free', '&Frei:|&Free:']]), fNum(v, 'free', null, 0.01, 359.99, { step: 0.01, slider: false })));
  if (await dialog({ title: T('Drehen|Rotate'), body }) !== 'ok') return;
  app.prefs.rotate = { ...v }; app.savePrefs();
  let deg = v.deg === 'free' ? v.free : v.deg; if (v.dir === 'left') deg = -deg;
  await app.busy(() => doc.transform(T('Drehen|Rotate'), (img, isMask) => rotateImg(img, deg, isMask ? [255, 255, 255] : (doc.maskEdit ? grayOf(app.bg) : app.bg))));
  app.fitAfterResize(doc);
}
async function dlgBorders() {
  const doc = app.doc; if (!doc) return;
  const v = { t: 10, b: 10, l: 10, r: 10, sym: true };
  let F = {}; let lock = false;
  const sym = k => { if (lock || !v.sym) return; lock = true; for (const o of ['t', 'b', 'l', 'r']) if (o !== k) F[o].setValue(v[k]); lock = false; };
  for (const [k, l] of [['t', '&Oben:|&Top:'], ['b', '&Unten:|&Bottom:'], ['l', '&Links:|&Left:'], ['r', '&Rechts:|&Right:']]) F[k] = fNum(v, k, l, 0, 2000, { slider: false, onchange: () => sym(k) });
  const body = h('div', { class: 'vbox' }, fCheck(v, 'sym', '&Symmetrisch|&Symmetric'), fGroup('Rand (Pixel)|Border (pixels)', F.t, F.b, F.l, F.r), h('div', { class: 'small' }, T('Der Rand erhält die Hintergrundfarbe.|The border uses the background color.')));
  if (await dialog({ title: T('Rand hinzufügen|Add Borders'), body }) !== 'ok') return;
  doc.transform(T('Rand hinzufügen|Add Borders'), (img, isMask) => addBordersImg(img, v.t, v.b, v.l, v.r, isMask ? [255, 255, 255] : (doc.maskEdit ? grayOf(app.bg) : app.bg)));
  app.fitAfterResize(doc);
}
const FILE_TYPE_NAMES = { png: 'Portable Network Graphics', jpg: 'JPEG - JFIF Compliant', jpeg: 'JPEG - JFIF Compliant', jfif: 'JPEG - JFIF Compliant', gif: 'CompuServe Graphics Interchange',
  bmp: 'OS/2 or Windows Bitmap', tga: 'Truevision Targa', pcx: 'Zsoft Paintbrush', tif: 'Tagged Image File Format', tiff: 'Tagged Image File Format', webp: 'WebP', ico: 'Windows Icon', svg: 'Scalable Vector Graphics', avif: 'AVIF' };
function dlgImageInfo() {
  const d = app.doc; if (!d) return;
  const bits = { 1: 1, 4: 4, 8: 8, gray: 8, 15: 15, 16: 16, 24: 24 }[d.depth] || 24;
  const K = n => Math.round(n / 1024) + 'K', yes = b => b ? T('Ja|Yes') : T('Nein|No');
  const undoBytes = d.undo.reduce((a, e) => a + e.bytes, 0) + d.redo.reduce((a, e) => a + e.bytes, 0);
  const selBytes = d.sel ? d.sel.w * d.sel.h : 0, maskBytes = d.mask ? d.w * d.h : 0, imgBytes = d.w * d.h * bits / 8;
  const grp = (title, rows) => fGroup(title, h('table', { class: 'infotab' }, rows.map(([a, b]) => h('tr', {}, h('td', {}, T(a)), h('td', { class: 'r' }, String(b))))));
  const body = h('div', { class: 'vbox imginfo' },
    grp('Bild|Image', [['Breite:|Width:', d.w], ['Höhe:|Height:', d.h], ['Bits pro Pixel:|Bits Per Pixel:', bits], ['Auflösung:|Resolution:', d.dpi ? d.dpi + ' dpi' : T('Nicht gespeichert|Not stored')], ['Max. Anzahl Farben:|Max # of Colors:', bits >= 24 ? '16,777,216' : (2 ** bits).toLocaleString('en')]]),
    grp('Quelldatei|Source File', [['Dateiname:|File Name:', d.fileName || ''], ['Dateityp:|File Type:', FILE_TYPE_NAMES[d.fileType] || ''], ['Untertyp:|Sub Type:', d.fileType ? d.fileType.toUpperCase() : ''], ['Transparenter Index:|Transparent Index:', !d.trans ? T('Keiner|None') : isPaletted(d) && d.transIndex() >= 0 ? d.transIndex() : `R ${d.trans[0]}, G ${d.trans[1]}, B ${d.trans[2]}`]]),
    grp('Status|Status', [['Geändert?|Has Been Changed?', yes(d.dirty)], ['Auswahl vorhanden?|Has a Selection?', yes(!!d.sel)], ['Maske vorhanden?|Has Mask Channel?', yes(!!d.mask)]]),
    grp('Speicherbedarf|Memory Used', [['Bild:|Image:', K(imgBytes)], ['Auswahl:|Selection:', K(selBytes)], ['Maske:|Mask:', K(maskBytes)], ['Rückgängig:|Undo:', K(undoBytes)], ['Gesamt:|Total:', K(imgBytes + selBytes + maskBytes + undoBytes)]]));
  return dialog({ title: T('Bildinformationen|Image Information'), body, buttons: [{ id: 'ok', label: 'OK' }], help: T('Zeigt Größe, Farbtiefe, Quelldatei und Speicherbedarf des aktiven Bildes.|Shows size, color depth, source file and memory usage of the active image.') });
}
const ARITH = [['add', 'Addieren|Add'], ['sub', 'Subtrahieren|Subtract'], ['mul', 'Multiplizieren|Multiply'], ['diff', 'Differenz|Difference'], ['dark', 'Dunkelstes|Darkest'],
  ['light', 'Hellstes|Lightest'], ['avg', 'Mittelwert|Average'], ['and', 'UND|AND'], ['or', 'ODER|OR'], ['xor', 'XOR|XOR']];
async function dlgArithmetic() {
  const docs = app.docs(); if (!docs.length) return;
  const v = { a: app.doc.id, b: (docs[1] || docs[0]).id, fn: 'add', div: 1, bias: 0, clip: true };
  const opts = docs.map(d => [d.id, d.name]);
  const body = h('div', { class: 'vbox' }, fSelect(v, 'a', 'Bild &1:|Image &1:', opts), fSelect(v, 'b', 'Bild &2:|Image &2:', opts),
    fSelect(v, 'fn', '&Funktion:|&Function:', ARITH), fNum(v, 'div', '&Teiler:|&Divisor:', 1, 255, { slider: false }), fNum(v, 'bias', '&Verschiebung:|&Bias:', -255, 255, { slider: false }),
    fCheck(v, 'clip', '&Farbwerte begrenzen (sonst umbrechen)|&Clip color values (otherwise wrap)'));
  if (await dialog({ title: T('Bildarithmetik|Image Arithmetic'), body }) !== 'ok') return;
  const A = docs.find(d => d.id === v.a), B = docs.find(d => d.id === v.b); if (!A || !B) return;
  const ia = A.composite(), ib = B.composite(), w = Math.max(A.w, B.w), hh = Math.max(A.h, B.h), out = new ImageData(w, hh), o = out.data;
  const f = { add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b / 255, diff: (a, b) => Math.abs(a - b), dark: Math.min, light: Math.max, avg: (a, b) => (a + b) / 2, and: (a, b) => a & b, or: (a, b) => a | b, xor: (a, b) => a ^ b }[v.fn];
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const q = (y * w + x) * 4, inA = x < A.w && y < A.h, inB = x < B.w && y < B.h, pa = (y * A.w + x) * 4, pb = (y * B.w + x) * 4;
    for (let c = 0; c < 3; c++) {
      const a = inA ? ia.data[pa + c] : 0, b = inB ? ib.data[pb + c] : 0; let r = f(a, b) / v.div + v.bias;
      o[q + c] = v.clip ? r : ((Math.round(r) % 256) + 256) % 256;
    }
    o[q + 3] = 255;
  }
  app.addDoc(new ImageDoc(w, hh, { img: out }));
}

// ---------------------------------------------------------------- Farbtiefe / Palette
async function dlgDecreaseDepth(kind) {
  const doc = app.doc; if (!doc) return;
  const v = { pal: 'optimized', red: 'fs', n: 64 };
  const names = { 2: '2 Farben (1 Bit)|2 Colors (1 bit)', 16: '16 Farben (4 Bit)|16 Colors (4 bit)', 256: '256 Farben (8 Bit)|256 Colors (8 bit)', 32768: '32 K Farben (15 Bit)|32K Colors (15 bit)', 65536: '64 K Farben (16 Bit)|64K Colors (16 bit)', x: 'X Farben (4/8 Bit)|X Colors (4/8 bit)' };
  const palOpts = kind === 2 ? [['gray', 'Graustufen (Schwarz/Weiß)|Grey values (black/white)'], ['optimized', 'Optimiert|Optimized']]
    : kind === 16 ? [['windows', 'Windows-Palette|Windows palette'], ['optimized', 'Optimiert (Median Cut)|Optimized (median cut)']]
      : kind === 256 || kind === 'x' ? [['optimized', 'Optimiert (Median Cut)|Optimized (median cut)'], ['standard', 'Standardpalette|Standard palette']] : null;
  if (palOpts) v.pal = palOpts[0][0];
  const body = h('div', { class: 'vbox' },
    kind === 'x' ? fNum(v, 'n', '&Anzahl der Farben:|&Number of colors:', 2, 256, { slider: false }) : null,
    palOpts ? fGroup('Palette|Palette', fRadio(v, 'pal', palOpts)) : null,
    fGroup('Reduktionsverfahren|Reduction method', fRadio(v, 'red', [['nearest', '&Nächste Farbe|&Nearest color'], ['ordered', '&Geordnete Rasterung|&Ordered dither'], ['fs', '&Fehlerverteilung|&Error diffusion']])));
  if (await dialog({ title: T('Farbtiefe verringern – |Decrease Color Depth – ') + T(names[kind]), body }) !== 'ok') return;
  await app.busy(() => {
    const img = doc.composite(), key = keyOf(doc.trans); let pal = null, depth = 8;
    const isKey = (d, i) => key >= 0 && (d[i] << 16 | d[i + 1] << 8 | d[i + 2]) === key;
    if (kind === 32768 || kind === 65536) {
      const bits = kind === 32768 ? [5, 5, 5] : [5, 6, 5];
      const q = (val, b) => { const n = (1 << b) - 1; return Math.round(clamp(val, 0, 255) / 255 * n) * 255 / n; };
      doc.transform(T('Farbtiefe verringern|Decrease Color Depth'), (im, isMask) => {
        if (isMask) return im; const out = cloneImageData(im), d = out.data;
        for (let i = 0; i < d.length; i += 4) {
          if (isKey(d, i)) continue; // transparente Pixel bleiben
          for (let c = 0; c < 3; c++) d[i + c] = q(d[i + c] + (v.red === 'ordered' ? (BAYER4[((i >> 2) % im.width & 3) + (((i >> 2) / im.width | 0) & 3) * 4] / 16 - 0.5) * 8 : v.red === 'fs' ? (Math.random() - 0.5) * 6 : 0), bits[c]);
          if (isKey(d, i)) d[i + 2] = q(d[i + 2] + (d[i + 2] >= 128 ? -9 : 9), bits[2]); // nicht versehentlich transparent werden
        }
        return out;
      }, true, d => { d.depth = kind === 32768 ? 15 : 16; d.palette = null; });
      return;
    }
    const n = kind === 'x' ? v.n : kind;
    if (v.pal === 'gray' && kind === 2) pal = [[0, 0, 0], [255, 255, 255]];
    else if (v.pal === 'windows') pal = PAL_WIN16;
    else if (v.pal === 'standard') pal = PAL_STANDARD;
    else pal = key >= 0 ? medianCut(withoutKey(img.data, key), Math.max(1, n - 1)).concat([doc.trans.slice()]) : medianCut(img.data, n);
    let src = img; if (v.pal === 'gray' && kind === 2) src = grayImg(img);
    depth = n <= 2 ? 1 : n <= 16 ? 4 : 8;
    const ki = key >= 0 && src === img ? pal.findIndex(c => keyOf(c) === key) : -1;
    const mapped = mapToPalette(src, pal, v.red, ki >= 0 ? key : -1, ki);
    doc.transform(T('Farbtiefe verringern|Decrease Color Depth'), (im, isMask) => isMask ? im : mapped.out, true, d => { d.depth = depth; d.palette = pal.map(c => c.slice()); if (ki < 0) d.trans = null; });
  });
}
async function dlgEditPalette() {
  const doc = app.doc; if (!doc) return;
  if (!doc.palette || doc.depth === 24 || doc.depth === 15 || doc.depth === 16) { msgbox(T('Die Palette kann nur bei Bildern mit höchstens 256 Farben bearbeitet werden.\nVerringern Sie zuerst die Farbtiefe (Colors > Decrease Color Depth).|The palette can only be edited for images with 256 colors or fewer.\nDecrease the color depth first (Colors > Decrease Color Depth).'), { icon: 'info' }); return; }
  const orig = doc.palette, pal = orig.map(c => c.slice()), st = { sort: 'index' }; let sel = 0;
  const grid = h('div', { class: 'palpanel sunken' }), idxEl = h('span'), colEl = h('span');
  const status = () => { const c = pal[sel]; idxEl.textContent = T('Palettenindex: |Palette index: ') + sel; colEl.textContent = T('Farbe: |Color: ') + `R:${c[0]}, G:${c[1]}, B:${c[2]}`; };
  const order = () => {
    const ix = pal.map((c, i) => i);
    if (st.sort === 'lum') ix.sort((a, b) => luma(...pal[a]) - luma(...pal[b]));
    else if (st.sort === 'hue') ix.sort((a, b) => rgbToHsl(...pal[a])[0] - rgbToHsl(...pal[b])[0] || luma(...pal[a]) - luma(...pal[b]));
    return ix;
  };
  const draw = () => {
    grid.innerHTML = '';
    for (const i of order()) {
      const cell = h('div', { class: 'palcell' + (i === sel ? ' sel' : ''), style: { background: cssColor(pal[i]) } });
      cell.addEventListener('click', () => { sel = i; draw(); });
      cell.addEventListener('dblclick', async () => { sel = i; const n = await colorDialog(pal[i], T('Palettenfarbe |Palette Color ') + i); if (n) pal[i] = n; draw(); });
      grid.append(cell);
    }
    status();
  };
  draw();
  const body = h('div', { class: 'vbox' }, h('div', { class: 'center' }, fSelect(st, 'sort', '&Sortierung:|&Sort order:', [['index', 'Palettenreihenfolge|Palette Order'], ['hue', 'Nach Farbton|By Hue'], ['lum', 'Nach Helligkeit|By Luminance']], draw)),
    grid, h('div', { class: 'hbox palstatus' }, idxEl, colEl));
  const r = await dialog({ title: T('Palette bearbeiten|Edit Palette'), body, side: true,
    buttons: [{ id: 'ok', label: 'OK' }, { id: 'cancel', label: T('Abbrechen|Cancel') }, { id: 'revert', label: T('&Zurücksetzen|&Revert'), fn: () => { orig.forEach((c, i) => { pal[i] = c.slice(); }); draw(); } }],
    help: T('Doppelklicken Sie auf eine Farbe, um sie zu ändern. Alle Pixel mit dieser Farbe werden angepasst.|Double-click a color to change it. All pixels using that color are updated.') });
  if (r !== 'ok') return;
  const changes = new Map(); orig.forEach((c, i) => { if (c.join() !== pal[i].join()) changes.set(c.join(), pal[i]); });
  if (!changes.size) return;
  doc.transform(T('Palette bearbeiten|Edit Palette'), (im, isMask) => {
    if (isMask) return im; const out = cloneImageData(im), d = out.data;
    for (let i = 0; i < d.length; i += 4) { const n = changes.get(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); if (n) { d[i] = n[0]; d[i + 1] = n[1]; d[i + 2] = n[2]; } }
    return out;
  }, true, d => {
    d.palette = pal; if (d.trans) { const n = changes.get(d.trans.join()); if (n) d.trans = n.slice(); }
    // Bekommt ein Graustufenbild bunte Palettenfarben, wird es wie in PSP ein 256-Farben-Bild
    if (d.depth === 'gray' && !pal.every(c => c[0] === c[1] && c[1] === c[2])) d.depth = 8;
  });
}

// ---------------------------------------------------------------- Palettentransparenz
// Eine Farbe des Bildes gilt als durchsichtig; GIF, PNG, TIFF und WebP speichern sie als transparent.
async function dlgTransparency() {
  const doc = app.doc; if (!doc) return;
  const pal = isPaletted(doc) ? doc.palette : null, cur = pal ? doc.transIndex() : -1;
  const nearest = c => { const id = new ImageData(1, 1); id.data.set([c[0], c[1], c[2], 255]); return mapToPalette(id, pal).idx[0]; };
  const bgKey = pal ? pal[nearest(app.bg)] : app.bg.slice();
  const v = { mode: !doc.trans ? 'none' : pal && cur >= 0 ? 'index' : 'cur', index: Math.max(0, cur) };
  const chip = c => h('span', { class: 'colorchip', style: { background: cssColor(c) } });
  const opts = [['none', '&Keine Transparenz|&No transparency'], ['bg', 'Transparenzwert auf die aktuelle &Hintergrundfarbe setzen|Set the transparency value to the current &background color']];
  if (pal) opts.push(['index', 'Transparenzwert auf &Paletteneintrag setzen:|Set the transparency value to &palette entry:']);
  else if (doc.trans) opts.push(['cur', 'Aktuelle transparente &Farbe beibehalten|&Keep the current transparent color']);
  const radios = fRadio(v, 'mode', opts, () => sync()), rows = radios.children;
  rows[1].append(chip(bgKey));
  let num = null, idxChip = null, grid = null;
  const setIndex = i => { v.index = i; v.mode = 'index'; sync(); };
  const sync = () => {
    radios.querySelectorAll('input[type=radio]').forEach((rb, k) => { rb.checked = opts[k][0] === v.mode; });
    if (!pal) return;
    idxChip.style.background = cssColor(pal[v.index]);
    if (+num.input.value !== v.index) num.setValue(v.index);
    grid.querySelectorAll('.palcell').forEach((c, i) => c.classList.toggle('sel', v.mode === 'index' && i === v.index));
  };
  if (pal) {
    num = fNum(v, 'index', null, 0, pal.length - 1, { slider: false, width: 40, onchange: i => setIndex(i) }); idxChip = chip(pal[v.index]);
    rows[2].append(num, idxChip);
    grid = h('div', { class: 'palpanel sunken', style: { height: 'auto', maxHeight: '330px' } });
    pal.forEach((c, i) => { const cell = h('div', { class: 'palcell', style: { background: cssColor(c) }, 'data-tip': `${i}: R ${c[0]}, G ${c[1]}, B ${c[2]}` }); cell.addEventListener('click', () => setIndex(i)); grid.append(cell); });
  }
  const body = h('div', { class: 'vbox' }, radios, grid,
    pal ? null : h('div', { class: 'small', style: { maxWidth: '380px' } }, T('Tipp: Mit der Pipette und der rechten Maustaste übernehmen Sie eine Bildfarbe als Hintergrundfarbe.|Tip: click the Dropper with the right mouse button to pick an image color as the background color.')));
  setTimeout(sync, 0);
  if (await dialog({ title: T('Palettentransparenz festlegen|Set Palette Transparency'), body,
    help: T('Alle Pixel in der transparenten Farbe werden beim Speichern als GIF, PNG, TIFF oder WebP durchsichtig. Colors > View Palette Transparency zeigt sie als grau-weißes Schachbrett. Malen Sie mit der transparenten Farbe, um Bereiche durchsichtig zu machen.|All pixels in the transparent color become see-through when you save as GIF, PNG, TIFF or WebP. Colors > View Palette Transparency shows them as a grey and white checkerboard. Paint with the transparent color to make areas see-through.') }) !== 'ok') return;
  const key = v.mode === 'bg' ? bgKey : v.mode === 'index' ? pal[v.index] : v.mode === 'cur' ? doc.trans : null;
  if (sameColor(key, doc.trans)) { if (key && !doc.transView) doc.setTransView(true); return; }
  doc.setTrans(key, T('Palettentransparenz festlegen|Set Palette Transparency'));
}

// ---------------------------------------------------------------- Auswahl ändern
async function dlgSelModify(kind) {
  const doc = app.doc; if (!doc || !doc.sel) return;
  const v = { n: kind === 'feather' ? 4 : 2 };
  const title = { feather: 'Weiche Kante|Feather', expand: 'Auswahl erweitern|Expand Selection', contract: 'Auswahl verkleinern|Contract Selection' }[kind];
  if (await dialog({ title: T(title), body: fNum(v, 'n', kind === 'feather' ? '&Breite (Pixel):|&Width (pixels):' : '&Anzahl Pixel:|&Number of pixels:', 1, 200, { slider: false }) }) !== 'ok') return;
  doc.begin(T(title));
  const s = kind === 'feather' ? featherSel(doc.sel, v.n) : morphSel(doc.sel, v.n, kind === 'expand');
  doc.sel = s ? s.clipTo(doc.w, doc.h) : null; doc.end(); doc.redraw();
}

// ---------------------------------------------------------------- Text
// Schriften: ohne Berechtigung werden gängige Schriften auf Vorhandensein geprüft;
// mit „Load installed fonts“ (Chrome/Edge) kommen alle installierten Schriften dazu
const FONT_GENERIC = ['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy'];
const FONT_CANDIDATES = ['DejaVu Sans', 'DejaVu Sans Mono', 'DejaVu Serif', 'Liberation Sans', 'Liberation Sans Narrow', 'Liberation Serif', 'Liberation Mono',
  'Noto Sans', 'Noto Serif', 'Noto Sans Mono', 'Noto Mono', 'Ubuntu', 'Ubuntu Mono', 'Ubuntu Condensed', 'Cantarell', 'Open Sans', 'Roboto', 'Roboto Mono', 'Roboto Slab',
  'Lato', 'Source Sans Pro', 'Source Serif Pro', 'Source Code Pro', 'Fira Sans', 'Fira Mono', 'Droid Sans', 'Droid Serif', 'Droid Sans Mono', 'Linux Libertine O',
  'Linux Biolinum O', 'Comic Neue', 'Purisa', 'FreeSans', 'FreeSerif', 'FreeMono', 'Nimbus Sans', 'Nimbus Sans Narrow', 'Nimbus Roman', 'Nimbus Mono PS', 'URW Bookman',
  'URW Gothic', 'C059', 'P052', 'Z003', 'Bitstream Charter', 'Courier 10 Pitch', 'Arial', 'Arial Black', 'Arial Narrow', 'Helvetica', 'Times New Roman', 'Times',
  'Courier New', 'Courier', 'Verdana', 'Georgia', 'Tahoma', 'Trebuchet MS', 'Comic Sans MS', 'Impact', 'Calibri', 'Cambria', 'Candara', 'Consolas', 'Constantia',
  'Corbel', 'Segoe UI', 'Segoe Print', 'Segoe Script', 'Palatino Linotype', 'Book Antiqua', 'Garamond', 'Century Gothic', 'Franklin Gothic Medium', 'Lucida Console',
  'Lucida Sans Unicode', 'MS Sans Serif', 'MS Serif', 'Wingdings', 'Webdings', 'Symbol', 'Gill Sans', 'Futura', 'Optima', 'Menlo', 'Monaco', 'Avenir', 'Baskerville',
  'Didot', 'American Typewriter', 'Chalkboard', 'Marker Felt', 'Papyrus', 'Brush Script MT'];
let localFonts = null, detectedFonts = null;
// Eine Schrift gilt als installiert, wenn sie einen Probetext anders breit setzt als die Ersatzschriften
function fontInstalled(g, name) {
  const s = 'mmmmmmmmmmlli WW@#%&1234567890 ÄÖÜß';
  for (const base of ['monospace', 'serif', 'sans-serif']) {
    g.font = `72px ${base}`; const w0 = g.measureText(s).width;
    g.font = `72px "${name}", ${base}`; if (g.measureText(s).width !== w0) return true;
  }
  return false;
}
function availableFonts() {
  if (localFonts) return localFonts;
  if (!detectedFonts) { const g = newCanvas(8, 8).getContext('2d'); detectedFonts = FONT_CANDIDATES.filter(n => fontInstalled(g, n)).sort((a, b) => a.localeCompare(b)); }
  return detectedFonts;
}
// ask = false: nur laden, wenn die Berechtigung schon erteilt ist (keine Rückfrage)
async function loadLocalFonts(ask) {
  if (!window.queryLocalFonts) return false;
  if (!ask) { try { if ((await navigator.permissions.query({ name: 'local-fonts' })).state !== 'granted') return false; } catch (e) { return false; } }
  const fam = [...new Set((await window.queryLocalFonts()).map(x => x.family))].filter(n => n && !n.startsWith('.')).sort((a, b) => a.localeCompare(b));
  if (!fam.length) return false;
  localFonts = fam; return true;
}
const fontCSS = n => FONT_GENERIC.includes(n) ? n : `"${n.replace(/"/g, '')}"`;
function textFont(o, px) { return `${o.italic ? 'italic ' : ''}${o.bold ? 'bold ' : ''}${px}px ${fontCSS(o.font)}, sans-serif`; }
function renderTextImg(o, color) {
  const px = Math.max(1, Math.round(o.size * 96 / 72)), font = textFont(o, px);
  const meas = newCanvas(1, 1).getContext('2d'); meas.font = font;
  const lines = String(o.text).replace(/\r/g, '').split('\n'), lh = Math.round(px * 1.25), pad = Math.ceil(px * 0.25) + 2;
  const widths = lines.map(l => meas.measureText(l).width), mw = Math.max(1, ...widths);
  const W = Math.ceil(mw + pad * 2 + (o.italic ? px * 0.3 : 0)), H = lh * lines.length + pad * 2;
  const c = newCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.font = font; g.fillStyle = '#000'; g.textBaseline = 'alphabetic';
  const asc = meas.measureText('ÄHg').actualBoundingBoxAscent || px * 0.8;
  lines.forEach((l, i) => {
    const x = o.align === 'center' ? pad + (mw - widths[i]) / 2 : o.align === 'right' ? pad + mw - widths[i] : pad, y = pad + i * lh + asc + (lh - px) / 2;
    g.fillText(l, x, y);
    const th = Math.max(1, Math.round(px / 14));
    if (o.underline) g.fillRect(x, Math.round(y + px * 0.12), widths[i], th);
    if (o.strike) g.fillRect(x, Math.round(y - px * 0.3), widths[i], th);
  });
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { let a = d[i + 3]; if (!o.aa) a = a >= 128 ? 255 : 0; d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2]; d[i + 3] = a; }
  return img;
}
async function textDialog(v, p, btn) {
  const doc = v.doc, o = app.opts.text, t = { ...o };
  t.style = (o.bold ? 'b' : '') + (o.italic ? 'i' : '') || 'r';
  const sample = h('div', { class: 'textsample sunken' }, 'AaBbYyZz');
  const ta = h('textarea', { class: 'inp sunken', rows: 4, style: { width: '100%' } }); ta.value = t.text;
  const upd = () => { t.bold = t.style.includes('b'); t.italic = t.style.includes('i'); sample.style.font = textFont(t, Math.min(40, Math.round(t.size * 96 / 72))); sample.style.textDecoration = (t.underline ? 'underline ' : '') + (t.strike ? 'line-through' : ''); sample.style.color = cssColor(toolColor(btn)); sample.textContent = t.text.split('\n')[0] || 'AaBbYyZz'; };
  ta.addEventListener('input', () => { t.text = ta.value; upd(); });
  // Schriftauswahl: Liste aller verfügbaren Schriften, jede in ihrer eigenen Darstellung
  const fontSel = h('select', { class: 'inp sunken fontsel' });
  const fillFonts = () => {
    const list = availableFonts(), names = [...list, ...FONT_GENERIC.filter(n => !list.includes(n))];
    if (!names.includes(t.font)) names.unshift(t.font);
    fontSel.innerHTML = ''; for (const n of names) fontSel.append(h('option', { value: n, style: { fontFamily: fontCSS(n) } }, n));
    fontSel.value = t.font;
  };
  fontSel.addEventListener('change', () => { t.font = fontSel.value; upd(); });
  fillFonts();
  const fontF = h('label', { class: 'frow' }, h('span', { class: 'flabel', html: accHTML(T('&Schriftart:|&Name:')) }), fontSel);
  const fontsLoaded = () => { fillFonts(); loadBtn.disabled = true; loadBtn.dataset.tip = T(`${localFonts.length} installierte Schriften geladen|${localFonts.length} installed fonts loaded`); };
  const loadBtn = window.queryLocalFonts ? h('button', { class: 'btn raised', html: accHTML(T('Installierte Schriften &laden|&Load installed fonts')), onclick: async () => {
    try { if (await loadLocalFonts(true)) fontsLoaded(); else msgbox(T('Der Browser hat keine Schriften geliefert. Wurde die Berechtigung abgelehnt? Sie lässt sich über das Schloss-Symbol links in der Adressleiste wieder erlauben.|The browser returned no fonts. Was the permission denied? You can allow it again via the lock icon at the left of the address bar.'), { icon: 'warn' }); }
    catch (e) { msgbox(e.message, { icon: 'warn' }); }
  } }) : null;
  if (loadBtn && localFonts) loadBtn.disabled = true;
  else if (loadBtn) loadLocalFonts(false).then(ok => { if (ok) fontsLoaded(); }, () => {});
  // Kantenglättung nur bei Graustufen und 16 Mio. Farben (wie in PSP)
  const aaRow = fCheck(t, 'aa', '&Geglättet|&Antialias');
  if (doc.noAA) { aaRow.input.checked = false; aaRow.input.disabled = true; aaRow.classList.add('dis'); aaRow.dataset.tip = T('Nur bei Graustufenbildern und 16 Millionen Farben|Only for greyscale and 16 million color images'); }
  const body = h('div', { class: 'vbox' },
    h('div', { class: 'hbox top' },
      fGroup('Schrift|Font', h('div', { class: 'hbox' }, fontF, loadBtn), fSelect(t, 'style', 'S&til:|S&tyle:', [['r', 'Normal|Regular'], ['i', 'Kursiv|Italic'], ['b', 'Fett|Bold'], ['bi', 'Fett kursiv|Bold Italic']], upd),
        fNum(t, 'size', '&Größe (Punkt):|&Size (points):', 4, 1000, { slider: false, onchange: upd })),
      fGroup('Effekte|Effects', fCheck(t, 'strike', '&Durchgestrichen|Stri&keout', upd), fCheck(t, 'underline', '&Unterstrichen|&Underline', upd))),
    h('div', { class: 'hbox top' }, fGroup('Ausrichtung|Alignment', fRadio(t, 'align', [['left', '&Links|&Left'], ['center', '&Zentriert|&Center'], ['right', '&Rechts|&Right']], null, { row: true })),
      fGroup('Erstellen als|Create as', aaRow, fCheck(t, 'floating', 'Sch&webend|&Floating'))),
    fGroup('Text eingeben|Enter text here', ta), fGroup('Beispiel|Sample', sample));
  upd();
  if (await dialog({ title: T('Text hinzufügen|Add Text'), body, width: 600, focus: ta }) !== 'ok') return;
  t.text = ta.value; Object.assign(o, { font: t.font, size: t.size, bold: t.bold, italic: t.italic, underline: t.underline, strike: t.strike, align: t.align, aa: doc.noAA ? o.aa : t.aa, floating: t.floating, text: t.text });
  app.saveOpts();
  if (!t.text.trim()) return;
  const img = renderTextImg({ ...t, aa: t.aa && !doc.noAA }, toolColor(btn));
  doc.begin(T('Text|Text'));
  doc.setFloating(img, Math.round(p.x - img.width / 2), Math.round(p.y - img.height / 2));
  if (!t.floating) doc.defloat();
  doc.end(); app.updateStatus();
}

// ---------------------------------------------------------------- Einstellungen, Hilfe, Info
async function dlgPrefs() {
  const v = { ...app.prefs, lang: LANG };
  const body = h('div', { class: 'vbox' },
    fGroup('Allgemein|General', fSelect(v, 'lang', '&Sprache:|&Language:', [['de', 'Deutsch'], ['en', 'English']]),
      fCheck(v, 'tooltips', '&QuickInfo für Schaltflächen anzeigen|Show &tooltips'),
      fCheck(v, 'autoFit', '&Fenster beim Zoomen an Bild anpassen|&Fit window to image when zooming'),
      fCheck(v, 'precise', '&Präzise Mauszeiger (Fadenkreuz)|&Precise cursors (crosshair)'),
      fCheck(v, 'grid', 'Pixel&raster ab Zoom 4:1 anzeigen|Show pixel &grid at zoom 4:1 and above'),
      fCheck(v, 'confirmClose', 'Beim Schließen nach &Speichern fragen|Ask to &save when closing')),
    fGroup('Rückgängig|Undo', fNum(v, 'undoLevels', '&Schritte:|&Levels:', 1, 200, { slider: false }), fNum(v, 'undoMB', '&Max. Speicher (MB):|&Max. memory (MB):', 16, 8192, { slider: false })),
    fGroup('Dateien|Files', fNum(v, 'jpegQ', '&JPEG-Qualität:|&JPEG quality:', 1, 100), fCheck(v, 'askJpeg', 'JPEG-Qualität beim &Speichern abfragen|Ask for JPEG quality when &saving'),
      fNum(v, 'recentCount', 'Zuletzt geöffnete &Dateien im Menü:|&Recent files in File menu:', 0, 9, { slider: false })));
  if (await dialog({ title: T('Einstellungen|Preferences'), body }) !== 'ok') return;
  const lang = v.lang; delete v.lang;
  Object.assign(app.prefs, v); app.savePrefs(); app.applyPrefs(); trimRecent();
  if (lang !== LANG) { localStorage.setItem('rp.lang', lang); if (await confirmBox(T('Die Sprache wird nach einem Neustart umgestellt. Jetzt neu laden? (Ungespeicherte Bilder gehen verloren)|The language changes after a restart. Reload now? (Unsaved images will be lost)'))) { app.allowUnload = true; location.reload(); } }
}
async function dlgCaptureSetup() {
  const v = { ...app.prefs.capture, trigger: 'delay' };
  const body = h('div', { class: 'hbox top' },
    fGroup('Aufnahme|Capture', fRadio(v, 'kind', [['area', '&Bereich|&Area'], ['screen', '&Vollbild|&Full screen'], ['client', '&Clientbereich|&Client area'], ['window', '&Fenster|&Window'], ['object', '&Objekt|&Object']])),
    fGroup('Aufnahme auslösen durch|Activate capture using', fRadio(v, 'trigger', [['click', 'Rechte &Maustaste|&Right mouse click', true], ['hotkey', '&Tastenkürzel|&Hot key', true], ['delay', '&Zeitverzögerung|&Delay timer']]),
      h('div', { class: 'hbox indent' }, fNum(v, 'delay', null, 0, 60, { width: 40 }), T('Sekunden|seconds'))),
    fGroup('Optionen|Options', fCheck(v, 'cursor', 'Mauszeiger &einschließen|&Include cursor'), h('label', { class: 'fcheck dis' }, h('input', { type: 'checkbox', class: 'chk', disabled: true }), h('span', { html: accHTML(T('&Mehrere Aufnahmen|&Multiple captures')) }))));
  const r = await dialog({ title: T('Aufnahme einrichten|Capture Setup'), body,
    buttons: [{ id: 'ok', label: 'OK' }, { id: 'now', label: T('&Jetzt aufnehmen|Capture &Now') }, { id: 'cancel', label: T('Abbrechen|Cancel') }],
    help: T('Im Browser wird die Aufnahme über den Freigabedialog gestartet: Dort wählen Sie Bildschirm oder Fenster. Rechte Maustaste und systemweite Tastenkürzel sind im Browser nicht möglich; nutzen Sie die Zeitverzögerung. Bei „Bereich“ ziehen Sie danach eine Auswahl auf und wählen Image > Crop to Selection.|In the browser the capture starts with the sharing dialog where you pick a screen or window. Right mouse click and system-wide hot keys are not possible in a browser; use the delay timer. With “Area”, draw a selection afterwards and choose Image > Crop to Selection.') });
  if (r === 'cancel') return;
  delete v.trigger; app.prefs.capture = v; app.savePrefs();
  if (r === 'now') captureScreen(v.kind);
}
const SHORTCUTS = () => {
  const out = [];
  const walk = (items, path) => { for (const it of (typeof items === 'function' ? [] : items)) { if (it === '-' || !it) continue; if (it.sub) walk(it.sub, path + stripAcc(T(it.label)) + ' > '); else if (it.key) out.push([keyLabel(it.key), path + stripAcc(T(it.label))]); } };
  for (const m of MENUS) walk(m.items, stripAcc(T(m.label)) + ' > ');
  return out;
};
const HELP_TOPICS = [
  ['Bevor Sie beginnen|Before You Begin', ['RetroPaint ist ein Bildbearbeitungsprogramm im Stil der 90er-Jahre. Es läuft vollständig im Browser und benötigt keine Installation.|RetroPaint is a 1990s-style image editor. It runs entirely in the browser and needs no installation.',
    'Wer möchte, kann RetroPaint mit File > Install RetroPaint als App installieren (Chrome, Chromium, Edge, Brave). Es bekommt dann ein eigenes Fenster und einen Eintrag im Startmenü, öffnet Bilddateien per Doppelklick und läuft auch ohne Internetverbindung.|If you like, you can install RetroPaint as an app with File > Install RetroPaint (Chrome, Chromium, Edge, Brave). It then gets its own window and a start menu entry, opens image files by double-click and also works without an internet connection.',
    'Oben finden Sie die Menüleiste, die Symbolleiste, die Werkzeugpalette und die Steuerpalette mit den Optionen des aktiven Werkzeugs. Rechts liegt die Farbpalette.|At the top are the menu bar, the toolbar, the tool palette and the control palette with the options of the active tool. The color palette is on the right.',
    'Mit der linken Maustaste arbeiten Sie mit der Vordergrundfarbe, mit der rechten Maustaste mit der Hintergrundfarbe.|The left mouse button works with the foreground color, the right mouse button with the background color.']],
  ['Bilddateien öffnen|Opening Image Files', ['File > Open öffnet ein oder mehrere Bilder. Bilder lassen sich auch per Ziehen & Ablegen auf den Arbeitsbereich oder mit Ctrl+V aus der Zwischenablage öffnen.|File > Open opens one or more images. You can also drag images onto the workspace or paste them from the clipboard with Ctrl+V.',
    'Unterstützt werden PNG, JPEG, GIF, BMP, WebP, TIFF, TGA, PCX, ICO und SVG.|Supported formats: PNG, JPEG, GIF, BMP, WebP, TIFF, TGA, PCX, ICO and SVG.',
    'Unten im File-Menü stehen die zuletzt geöffneten Dateien. Chrome und Edge öffnen dabei die echte Datei (nach einer Rückfrage des Browsers). Firefox erlaubt das nicht; dort legt RetroPaint eine Kopie der Datei im Browser-Speicher ab. Wie viele Dateien die Liste zeigt, stellen Sie unter File > Preferences ein (0 schaltet sie ab).|The bottom of the File menu lists recently opened files. Chrome and Edge reopen the real file (after the browser asks for permission). Firefox does not allow this, so RetroPaint keeps a copy of the file in the browser storage there. Set the number of entries under File > Preferences (0 turns the list off).',
    'Bilder mit Transparenz (z. B. GIF oder PNG) erhalten beim Öffnen eine transparente Farbe. Halbtransparente Pixel werden dabei umgewandelt: unter 50 % Deckkraft durchsichtig, sonst auf Weiß verrechnet.|Images with transparency (e.g. GIF or PNG) get a transparent color when opened. Semi-transparent pixels are converted: below 50% opacity they become see-through, otherwise they are blended onto white.']],
  ['Bilddateien erstellen|Creating Image Files', ['File > New legt ein neues Bild an. Wählen Sie Breite, Höhe, Hintergrundfarbe und Bildtyp (2, 16, 256 oder 16,7 Millionen Farben).|File > New creates a new image. Choose width, height, background color and image type (2, 16, 256 or 16.7 million colors).']],
  ['Scannen|Scanning', ['File > Acquire holt Bilder vom Scanner, File > Select Source wählt Scanprogramm und Scanner. Im Acquire-Dialog stellen Sie Vorlage (Flachbett, Einzug, Duplex), Farben, Auflösung und Größe ein. Jede Seite öffnet sich in einem eigenen Fenster.|File > Acquire gets images from a scanner, File > Select Source chooses the scan program and the scanner. In the Acquire dialog you set the paper source (flatbed, feeder, duplex), colors, resolution and size. Each page opens in its own window.',
    'Ein Browser darf Scanner nicht selbst ansprechen. Deshalb braucht RetroPaint unter Linux den Scan-Helfer: ein kleines Programm, das NAPS2 aufruft oder, wenn NAPS2 fehlt, scanimage (SANE). Einmalig im Terminal installieren: ' + SCAN_INSTALL_CMD + '|A browser may not talk to scanners itself. That is why RetroPaint on Linux needs the scan helper: a small program that runs NAPS2 or, if NAPS2 is missing, scanimage (SANE). Install it once in a terminal: ' + SCAN_INSTALL_CMD,
    'Beim ersten Scan fragt der Browser, ob er „retropaint-scan“ öffnen und auf Geräte im lokalen Netzwerk zugreifen darf. Erlauben Sie beides. Der Helfer arbeitet nur auf Ihrem Rechner und beendet sich nach 10 Minuten ohne Scan.|On the first scan the browser asks whether it may open “retropaint-scan” and access devices on your local network. Allow both. The helper only works on your computer and stops after 10 minutes without a scan.']],
  ['Bilddateien verwalten|Managing Image Files', ['File > Save speichert das Bild, File > Save As unter neuem Namen oder in einem anderen Format, File > Save Copy As speichert eine Kopie.|File > Save saves the image, File > Save As saves under a new name or format, File > Save Copy As saves a copy.',
    'Mit File > Batch Conversion wandeln Sie viele Dateien auf einmal in ein anderes Format um.|File > Batch Conversion converts many files to another format at once.']],
  ['Drucken|Printing', ['File > Page Setup legt fest, wie das Bild auf das Papier kommt: Papierformat und Ausrichtung, die Ränder, ob das Bild auf der Seite zentriert wird, und seine Größe. Die Vorschau zeigt das Blatt mit dem Bild; die gestrichelte Linie ist der Druckbereich innerhalb der Ränder.|File > Page Setup sets how the image is placed on the paper: paper size and orientation, the margins, whether the image is centered on the page, and its size. The preview shows the sheet with the image; the dashed line is the printable area inside the margins.',
    'Die Größe hängt von der Auflösung des Bildes ab: Bei 100 % wird ein mit 300 dpi gescanntes Bild in Originalgröße gedruckt. Bilder ohne gespeicherte Auflösung (z. B. Bildschirmaufnahmen) rechnen mit 72 dpi. Statt der Skalierung können Sie auch Breite oder Höhe eingeben. „Fit to page“ passt das Bild in den Druckbereich ein. Die Auflösung steht unter Image > Image Information und wird beim Speichern als PNG, JPEG, BMP, PCX und TIFF mitgespeichert.|The size depends on the image resolution: at 100%, an image scanned at 300 dpi prints at its original size. Images without a stored resolution (screen captures, for example) use 72 dpi. Instead of the scale you can also enter a width or height. “Fit to page” fits the image into the printable area. The resolution is shown under Image > Image Information and is saved with PNG, JPEG, BMP, PCX and TIFF files.',
    'Unter Options drucken Sie in Graustufen, als Negativ oder mit dem Bildnamen unter dem Bild. File > Print (Ctrl+P) öffnet dann den Druckdialog des Browsers. Wählen Sie dort dasselbe Papierformat und lassen Sie Ränder und Skalierung auf „Standard“, sonst verschiebt der Browser das Bild. Ist das Bild größer als der Druckbereich, fragt RetroPaint vorher, ob es an die Seite angepasst werden soll.|Under Options you print in greyscale, as a negative or with the image name below the image. File > Print (Ctrl+P) then opens the browser’s print dialog. Choose the same paper size there and leave margins and scale at “Default”, otherwise the browser moves the image. If the image is larger than the printable area, RetroPaint first asks whether to fit it to the page.']],
  ['Den Browser verwenden|Using the Browser', ['File > Browse zeigt alle Bilder eines Ordners als Miniaturen. Ein Doppelklick öffnet das Bild.|File > Browse shows all images of a folder as thumbnails. Double-click a thumbnail to open the image.']],
  ['Mit Bildfenstern arbeiten|Working with Image Windows', ['Jedes Bild hat ein eigenes Fenster. Der Titel zeigt Name und Zoomstufe, z. B. „Image1 [1:1]“; ein * bedeutet ungespeicherte Änderungen.|Every image has its own window. The title shows name and zoom level, e.g. “Image1 [1:1]”; a * marks unsaved changes.',
    'Das Window-Menü ordnet Fenster überlappend oder nebeneinander an, öffnet ein weiteres Fenster desselben Bildes oder dupliziert das Bild.|The Window menu cascades or tiles windows, opens another window on the same image or duplicates the image.']],
  ['Mit Auswahlen arbeiten|Working with Selections', ['Mit Auswahl, Freihand und Zauberstab legen Sie fest, welcher Bildteil bearbeitet wird. Shift fügt hinzu, Ctrl entfernt.|Use the Selection, Freehand and Magic Wand tools to choose which part of the image is edited. Shift adds, Ctrl removes.',
    'Ziehen in einer Auswahl verschiebt den Inhalt; er schwebt dann über dem Bild, bis Sie Selections > Defloat wählen. Die alte Stelle erhält die Hintergrundfarbe.|Dragging inside a selection moves its contents; it floats above the image until you choose Selections > Defloat. The old area is filled with the background color.']],
  ['Mit Farben arbeiten|Working with Colors', ['Klicken Sie in der Farbpalette mit links für die Vordergrund- und mit rechts für die Hintergrundfarbe. Ein Klick auf eines der beiden Farbfelder öffnet den Farbdialog. Der Pfeil tauscht beide Farben.|Click the color palette with the left button for the foreground color and with the right button for the background color. Click one of the two color boxes to open the color dialog. The arrow swaps both colors.',
    'Bilder mit 2, 16 oder 256 Farben enthalten nur Farben ihrer Palette – wie in Paint Shop Pro. Was Sie malen, zeichnen, einfügen oder per Effekt ändern, wird auf die nächste Palettenfarbe umgerechnet, und Glätten (Antialias) ist abgeschaltet. Ein Klick auf das Vorder- oder Hintergrundfarbfeld zeigt dann die Bildpalette zur Auswahl. Für beliebige Farben erhöhen Sie zuerst die Farbtiefe (Colors > Increase Color Depth).|Images with 2, 16 or 256 colors contain only the colors of their palette, as in Paint Shop Pro. Whatever you paint, draw, paste or change with an effect is converted to the nearest palette color, and antialias is switched off. Clicking the foreground or background color swatch then shows the image palette to choose from. For any color, first increase the color depth (Colors > Increase Color Depth).']],
  ['Grundlegende Bildbearbeitung|Basic Image Editing', ['Im Image-Menü spiegeln, drehen, beschneiden und skalieren Sie Bilder. Edit > Undo macht Schritte rückgängig.|Use the Image menu to flip, rotate, crop and resize images. Edit > Undo reverts steps.']],
  ['Malen und Zeichnen|Painting and Drawing', ['Pinsel, Airbrush, Radierer, Klonpinsel, Farbe ersetzen und Retuschieren verwenden die Pinseloptionen der Steuerpalette: Form, Größe, Deckfähigkeit, Härte, Dichte, Schritt und Papiertextur.|Paintbrush, Airbrush, Eraser, Clone Brush, Color Replacer and Retouch use the brush options of the control palette: shape, size, opacity, hardness, density, step and paper texture.',
    'Linie, Formen, Text und Füllen erzeugen Linien, Rechtecke, Ellipsen, Schrift und Farbflächen bzw. Verläufe.|Line, Shapes, Text and Flood Fill create lines, rectangles, ellipses, text and color fills or gradients.']],
  ['Farbfunktionen|Color Functions', ['Das Colors-Menü passt Helligkeit, Kontrast, Gamma, Farbton und Sättigung an, koloriert, erzeugt Graustufen und Negative und verringert oder erhöht die Farbtiefe.|The Colors menu adjusts brightness, contrast, gamma, hue and saturation, colorizes, creates greyscale and negatives, and decreases or increases the color depth.',
    'Colors > Set Palette Transparency legt eine transparente Farbe fest: die Hintergrundfarbe oder einen Paletteneintrag. Diese Pixel werden beim Speichern als GIF, PNG, TIFF oder WebP durchsichtig. Colors > View Palette Transparency zeigt sie als grau-weißes Schachbrett.|Colors > Set Palette Transparency chooses a transparent color: the background color or a palette entry. These pixels become see-through when you save as GIF, PNG, TIFF or WebP. Colors > View Palette Transparency shows them as a grey and white checkerboard.']],
  ['Bildverarbeitung|Image Processing', ['Image > Filter Browser und Image > Deformations bieten Weichzeichner, Schärfen, Kanten, Rauschen, Prägen, Mosaik sowie Verformungen wie Wirbel, Welle und Kräuseln. Eigene 5×5-Filter legen Sie unter Image > User Defined Filters an.|Image > Filter Browser and Image > Deformations offer blur, sharpen, edge, noise, emboss, mosaic and deformations such as twirl, wave and ripple. Create your own 5×5 filters under Image > User Defined Filters.']],
  ['Masken verwenden|Using Masks', ['Eine Maske schützt Bildbereiche: Schwarz ist geschützt, Weiß bearbeitbar. Masks > Edit lässt Sie die Maske in Graustufen malen, Masks > View zeigt geschützte Bereiche rot an.|A mask protects image areas: black is protected, white is editable. Masks > Edit lets you paint the mask in greys, Masks > View shows protected areas in red.']],
  ['Einstellungen|Preferences', ['File > Preferences stellt Sprache, Rückgängig-Schritte, JPEG-Qualität und weitere Optionen ein.|File > Preferences sets language, undo levels, JPEG quality and other options.']],
  ['Referenz|Reference', null],
];
function helpTopicBody(i) {
  const t = HELP_TOPICS[i];
  if (t[1]) return h('div', {}, t[1].map(p => h('p', {}, T(p))));
  return h('div', {}, h('p', {}, T('Tastaturbelegung:|Keyboard shortcuts:')), h('table', { class: 'info' }, SHORTCUTS().map(([k, l]) => h('tr', {}, h('td', {}, h('b', {}, k)), h('td', {}, l)))),
    h('p', {}, T('Werkzeuge:|Tools:')), h('table', { class: 'info' }, TOOL_ORDER.map(id => h('tr', {}, h('td', { html: iconSVG(id) }), h('td', {}, h('b', {}, T(TOOL_INFO[id][0]))), h('td', {}, T(TOOL_INFO[id][1]))))));
}
let helpWin = null, helpHistory = [];
function showHelpTopic(i, noHist) {
  if (!helpWin || !helpWin.el.isConnected) {
    helpWin = new Win({ palette: true, cls: 'helpwin', parent: document.body, title: T('RetroPaint-Hilfe|RetroPaint Help'), x: 40, y: 60, w: 480, h: 420, minW: 300, minH: 200 });
    helpHistory = [];
  }
  if (!noHist) helpHistory.push(i);
  const b = helpWin.body; b.innerHTML = '';
  const btn = (l, fn, dis) => h('button', { class: 'btn raised small-btn', html: accHTML(T(l)), disabled: !!dis, onclick: fn });
  b.append(h('div', { class: 'helpbar' }, btn('&Inhalt|&Contents', () => dlgHelp()), btn('I&ndex|&Index', () => dlgHelp('index')),
    btn('&Zurück|&Back', () => { helpHistory.pop(); const p = helpHistory[helpHistory.length - 1]; if (p != null) showHelpTopic(p, true); }, helpHistory.length < 2),
    btn('&Drucken|&Print', () => printHelp(i))),
    h('div', { class: 'helptext sunken' }, h('h2', {}, T(HELP_TOPICS[i][0])), helpTopicBody(i)));
  helpWin.show(true);
}
function printHelp(i) {
  const pa = document.getElementById('printarea'); pa.innerHTML = '';
  pa.append(h('h2', {}, T(HELP_TOPICS[i][0])), helpTopicBody(i)); setPrintPage('@page { margin: 15mm; }'); window.print();
}
async function dlgHelp(startTab) {
  const st = { tab: startTab || 'contents', sel: 0 }, page = h('div', { class: 'tabpage helppage' }), tabs = h('div', { class: 'tabs' });
  const keywords = []; HELP_TOPICS.forEach((t, i) => { keywords.push([T(t[0]), i]); }); TOOL_ORDER.forEach(id => keywords.push([T(TOOL_INFO[id][0]), HELP_TOPICS.length - 1]));
  for (const m of MENUS) keywords.push([stripAcc(T(m.label)), HELP_TOPICS.length - 1]);
  keywords.sort((a, b) => a[0].localeCompare(b[0]));
  let list;
  const BOOK = '<svg width="16" height="14" viewBox="0 0 16 14"><path d="M1.5 2.5l6-2 7 2v10l-7-2-6 2z" fill="#800080" stroke="#000"/><path d="M7.5 .5v10" stroke="#fff"/><path d="M3 3.5l3.5-1.2" stroke="#fff"/></svg>';
  const mkList = (items, book) => {
    list = h('div', { class: 'helplist sunken', tabindex: 0 }); list.value = items.length ? String(items[0][1]) : '';
    const rows = items.map(([l, i], n) => {
      const r = h('div', { class: 'hl-row' + (n === 0 ? ' sel' : ''), html: (book ? BOOK : '') + '<span>' + escapeHTML(l) + '</span>' });
      r.addEventListener('click', () => { rows.forEach(x => x.classList.remove('sel')); r.classList.add('sel'); list.value = String(i); });
      r.addEventListener('dblclick', () => { list.value = String(i); page.closest('.modal').closeDialog('open'); });
      return r;
    });
    list.append(...rows); return list;
  };
  const render = () => {
    tabs.innerHTML = ''; page.innerHTML = '';
    for (const [k, l] of [['contents', '&Inhalt|&Contents'], ['index', 'I&ndex|&Index'], ['find', '&Suchen|&Find']]) {
      const t = h('div', { class: 'tab' + (st.tab === k ? ' active' : ''), html: accHTML(T(l)) }); t.addEventListener('click', () => { st.tab = k; render(); }); tabs.append(t);
    }
    if (st.tab === 'contents') page.append(h('div', {}, T('Klicken Sie auf ein Buch und dann auf „Öffnen“. Oder klicken Sie auf eine andere Registerkarte, z. B. „Index“.|Click a book, and then click Open. Or click another tab, such as Index.')), mkList(HELP_TOPICS.map((t, i) => [T(t[0]), i]), true));
    else {
      const q = { s: '' }, f = fText(q, 's', st.tab === 'index' ? '&Geben Sie die ersten Buchstaben des gesuchten Wortes ein:|&Type the first few letters of the word you\'re looking for:' : '&Suchbegriff:|&Type the word(s) you want to find:', { width: 380 });
      f.classList.add('fstack');
      const source = st.tab === 'index' ? keywords : HELP_TOPICS.map((t, i) => [T(t[0]), i]);
      const wrap = h('div', {}, mkList(source));
      f.input.addEventListener('input', () => {
        const s = q.s.toLowerCase();
        const items = st.tab === 'index' ? source.filter(([l]) => l.toLowerCase().startsWith(s)) : source.filter(([l, i]) => !s || (l + ' ' + (HELP_TOPICS[i][1] || []).map(T).join(' ')).toLowerCase().includes(s));
        wrap.innerHTML = ''; wrap.append(mkList(items));
      });
      page.append(f, wrap);
    }
  };
  render();
  const r = await dialog({ title: T('Hilfethemen: RetroPaint-Hilfe|Help Topics: RetroPaint Help'), body: h('div', { class: 'helpdlg' }, tabs, page), width: 470,
    buttons: [{ id: 'open', label: T('Ö&ffnen|&Open'), def: true }, { id: 'print', label: T('&Drucken...|&Print...') }, { id: 'cancel', label: T('Abbrechen|Cancel') }] });
  if ((r === 'open' || r === 'print') && list && list.value !== '') { const i = +list.value; if (r === 'open') showHelpTopic(i); else printHelp(i); }
}
function dlgShortcuts() { showHelpTopic(HELP_TOPICS.length - 1); }
function dlgAbout() {
  const d = app.docs(), mem = d.reduce((a, x) => a + x.bytes, 0), undo = d.reduce((a, x) => a + x.undo.reduce((b, e) => b + e.bytes, 0), 0);
  const ua = navigator.userAgent, browser = (/Firefox\/[\d.]+/.exec(ua) || /Chrom(e|ium)\/[\d.]+/.exec(ua) || ['?'])[0];
  const info = [['RetroPaint Build Information', ''], ['  Build Mode:', 'Release'], ['  Runtime:', browser], ['  Language:', LANG === 'de' ? 'Deutsch' : 'English'],
    ['Memory / Display Status:', ''], ['  Images Open:', d.length], ['  Image Memory:', fmtBytes(mem)], ['  Undo Memory:', fmtBytes(undo)], ['  Screen:', `${screen.width} x ${screen.height} x ${screen.colorDepth} bit`]];
  const box = h('div', { class: 'sysinfo sunken' }, h('table', {}, info.map(([a, b]) => h('tr', {}, h('td', { style: { whiteSpace: 'pre' } }, a), h('td', {}, String(b))))));
  let close;
  const body = h('div', { class: 'vbox about' },
    h('div', { class: 'hbox top' }, h('img', { src: 'icons/icon-64.png', width: 48, height: 48, alt: '' }), h('div', { class: 'center grow' }, 'RetroPaint', h('br'), 'Version ' + APP_VERSION),
      h('button', { class: 'btn raised default', onclick: () => close && close('ok') }, 'OK')),
    h('div', { class: 'center' }, T('Bildbearbeitung im Stil der 90er-Jahre – läuft offline im Browser.|1990s-style image editing – runs offline in the browser.')),
    fGroup('Systeminformationen|System information', box));
  return dialog({ title: T('Info über RetroPaint|About RetroPaint'), body, buttons: [], init: ov => { close = ov.closeDialog; } });
}
