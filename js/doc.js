'use strict';
// ---------------------------------------------------------------- Bilddokument mit Rückgängig-Verlauf
let DOC_SEQ = 0;
class ImageDoc {
  constructor(w, hh, opt = {}) {
    this.id = ++DOC_SEQ; this.w = w; this.h = hh;
    this.name = opt.name || (T('Bild|Image') + this.id);
    if (opt.img) this.img = opt.img; else { this.img = new ImageData(w, hh); fillRGBA(this.img.data, opt.bg || [255, 255, 255]); }
    this.canvas = newCanvas(w, hh); this.ctx = this.canvas.getContext('2d');
    this.mask = null; this.maskEdit = false; this.maskView = false; this._ovl = null;
    this._sel = null; this.floating = null; this._weights = undefined;
    this.depth = opt.depth || 24; this.palette = opt.palette || null;
    this.dpi = opt.dpi || null;   // Auflösung aus der Datei bzw. vom Scanner; null = unbekannt (Drucken rechnet dann mit 72 dpi)
    // Transparente Farbe (wie „Set Palette Transparency“ in PSP 4); transView zeigt diese Pixel als Schachbrett
    this.trans = opt.trans ? opt.trans.slice(0, 3) : null; this.transView = opt.transView ?? !!opt.trans;
    this.undo = []; this.redo = []; this._tx = null; this._ftx = null;
    this.views = []; this.handle = opt.handle || null; this.fileName = opt.fileName || null; this.fileType = opt.fileType || null;
    this.fileSize = opt.fileSize || 0; this.fileDate = opt.fileDate || null; this.dirty = false;
    this.refresh();
  }
  get sel() { return this._sel; }
  set sel(s) { this._sel = s; this._weights = undefined; }
  get target() { return this.maskEdit && this.mask ? this.mask : this.img; }
  get bytes() { return this.w * this.h * 4 * (this.mask ? 2 : 1); }
  get showTrans() { return !!this.trans && this.transView && !this.maskEdit; }
  transIndex() { return this.trans && this.palette ? this.palette.findIndex(c => sameColor(c, this.trans)) : -1; }

  refresh(r) {
    const t = this.target;
    if (this.canvas.width !== this.w || this.canvas.height !== this.h) { this.canvas.width = this.w; this.canvas.height = this.h; r = null; }
    let x = 0, y = 0, x1 = this.w, y1 = this.h;
    if (r) { x = Math.max(0, Math.floor(r.x)); y = Math.max(0, Math.floor(r.y)); x1 = Math.min(this.w, Math.ceil(r.x + r.w)); y1 = Math.min(this.h, Math.ceil(r.y + r.h)); }
    if (x1 > x && y1 > y) {
      if (this._tx && t === this.img) this.snapRect(x, y, x1, y1);
      if (this.showTrans && t === this.img) {
        // Pixel in der transparenten Farbe durchsichtig zeichnen; die Ansicht legt das Schachbrett darunter
        const reg = new ImageData(cropBuf(t.data, this.w, x, y, x1 - x, y1 - y), x1 - x, y1 - y), d = reg.data, k = keyOf(this.trans);
        for (let i = 0; i < d.length; i += 4) if ((d[i] << 16 | d[i + 1] << 8 | d[i + 2]) === k) d[i + 3] = 0;
        this.ctx.putImageData(reg, x, y);
      } else if (r) this.ctx.putImageData(t, 0, 0, x, y, x1 - x, y1 - y);
      else this.ctx.putImageData(t, 0, 0);
    }
    if (t === this.mask) this._ovl = null;
    this.redraw(); bus.emit('docpix', this);
  }
  redraw() { for (const v of this.views) v.redraw(); }

  // ------------------------------------------------ Palettenbilder (2/16/256 Farben, Graustufen) enthalten nur Palettenfarben
  // Liefert k → nächste Palettenfarbe (gepackt 0xRRGGBB) oder null bei Bildern ohne Palette. Wie in mapToPalette
  // bekommt nur ein Pixel, das die transparente Farbe genau trifft, diesen Eintrag.
  paletteColor() {
    if (!isPaletted(this) || this.maskEdit) return null;
    const pal = this.palette, key = keyOf(this.trans), c = this._pc;
    if (c && c.pal === pal && c.key === key && c.depth === this.depth) return c.fn;
    const exact = new Set(pal.map(p => p[0] << 16 | p[1] << 8 | p[2])), cache = new Map();
    // Abkürzung über die Helligkeit nur bei vollständiger Graustufenpalette
    const gray = this.depth === 'gray' && exact.size === 256 && pal.every(p => p[0] === p[1] && p[1] === p[2]);
    const fn = k => {
      if (exact.has(k)) return k;
      let v = cache.get(k); if (v !== undefined) return v;
      const r = k >> 16 & 255, g = k >> 8 & 255, b = k & 255;
      if (gray) { let l = Math.round(luma(r, g, b)); if ((l << 16 | l << 8 | l) === key) l += l < 255 ? 1 : -1; v = l << 16 | l << 8 | l; }
      else {
        let bd = Infinity; v = 0;
        for (const p of pal) { const pk = p[0] << 16 | p[1] << 8 | p[2]; if (pk === key) continue; const dr = r - p[0], dg = g - p[1], db = b - p[2], d = dr * dr * 3 + dg * dg * 4 + db * db * 2; if (d < bd) { bd = d; v = pk; } }
      }
      if (cache.size > 500000) cache.clear();
      cache.set(k, v); return v;
    };
    this._pc = { pal, key, depth: this.depth, fn };
    return fn;
  }
  // Farbe [r,g,b] so, wie sie in diesem Bild ankommt
  effColor(c) { const f = this.paletteColor(); if (!f) return c; const k = f(c[0] << 16 | c[1] << 8 | c[2]); return [k >> 16 & 255, k >> 8 & 255, k & 255]; }
  // Kantenglättung gibt es nur bei Graustufen und 16 Mio. Farben (wie in PSP)
  get noAA() { return !this.maskEdit && !!this.palette && [1, 4, 8].includes(this.depth); }
  snapRect(x0, y0, x1, y1) {
    const f = this.paletteColor(); if (!f) return 0;
    const d = this.img.data, W = this.w; let n = 0, lk = -1, lv = -1;
    for (let y = y0; y < y1; y++) for (let i = (y * W + x0) * 4, e = (y * W + x1) * 4; i < e; i += 4) {
      const k = d[i] << 16 | d[i + 1] << 8 | d[i + 2], v = k === lk ? lv : f(k); lk = k; lv = v;
      if (v !== k) { d[i] = v >> 16 & 255; d[i + 1] = v >> 8 & 255; d[i + 2] = v & 255; n++; }
    }
    return n;
  }
  // Bild für eine schwebende Auswahl: Palettenfarben, Deckkraft nur ganz oder gar nicht
  snapImage(img) {
    const f = this.paletteColor(); if (!f) return img;
    const d = img.data, hard = this.noAA;
    for (let i = 0; i < d.length; i += 4) {
      if (hard) d[i + 3] = d[i + 3] >= 128 ? 255 : 0;
      if (!d[i + 3]) continue;
      const k = d[i] << 16 | d[i + 1] << 8 | d[i + 2], v = f(k);
      if (v !== k) { d[i] = v >> 16 & 255; d[i + 1] = v >> 8 & 255; d[i + 2] = v & 255; }
    }
    return img;
  }
  maskChanged() { this._ovl = null; this._weights = undefined; }
  setMaskEdit(on) { this.defloatTx(); this.maskEdit = !!on && !!this.mask; this.maskChanged(); this.refresh(); bus.emit('title', this); }

  // Gewichtung je Pixel aus Auswahl × Maske (null = alles 100 %)
  weights() {
    if (this._weights !== undefined) return this._weights;
    const W = this.w, H = this.h; let w = null;
    if (this._sel) w = this._sel.toFull(W, H);
    if (this.mask && !this.maskEdit) {
      const m = this.mask.data;
      if (!w) { w = new Uint8Array(W * H); for (let i = 0; i < w.length; i++) w[i] = m[i * 4]; }
      else for (let i = 0; i < w.length; i++) w[i] = (w[i] * m[i * 4] + 127) / 255;
    }
    return this._weights = w;
  }
  effectRect() { return this._sel ? this._sel.clipRect(this.w, this.h) : { x: 0, y: 0, w: this.w, h: this.h }; }
  pixel(x, y) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null; const d = this.target.data, i = (y * this.w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }

  // ------------------------------------------------ Transaktionen
  begin(label, keepFloat = false) {
    if (this._tx) this.end();
    const t = this.target;
    const before = t.data.slice();
    this._tx = { label, buf: t === this.img ? 'img' : 'mask', before, base: before, sel: this._sel, fl: this.floating };
    // Schwebende Auswahl zuerst verankern; "base" ist dann der Ausgangszustand für Effekte und Malstriche
    if (!keepFloat && this.floating) { this.defloat(); this._tx.base = this.target.data.slice(); }
  }
  get before() { return this._tx ? this._tx.base : this.target.data; }
  end() {
    const tx = this._tx; if (!tx) return false; this._tx = null;
    const t = tx.buf === 'mask' ? this.mask : this.img;
    if (!t || t.data.length !== tx.before.length) return false;
    if (tx.buf === 'img' && this.paletteColor()) {
      const b0 = diffBounds(tx.before, t.data, this.w, this.h);
      if (b0 && this.snapRect(b0.x, b0.y, b0.x + b0.w, b0.y + b0.h)) this.refresh(b0);
    }
    const b = diffBounds(tx.before, t.data, this.w, this.h);
    if (!b && tx.sel === this._sel && tx.fl === this.floating) return false;
    const e = { kind: 'r', label: tx.label, buf: tx.buf, selB: tx.sel, selA: this._sel, flB: tx.fl, flA: this.floating, bytes: 512 };
    if (b) { Object.assign(e, b); e.before = cropBuf(tx.before, this.w, b.x, b.y, b.w, b.h); e.after = cropBuf(t.data, this.w, b.x, b.y, b.w, b.h); e.bytes += e.before.length * 2; }
    if (tx.buf === 'mask') this.maskChanged();
    this.pushUndo(e); return true;
  }
  cancel() {
    const tx = this._tx; if (!tx) return; this._tx = null;
    const t = tx.buf === 'mask' ? this.mask : this.img;
    t.data.set(tx.before); this.sel = tx.sel; this.floating = tx.fl;
    if (tx.buf === 'mask') this.maskChanged();
    this.refresh();
  }
  snapshot() {
    return { w: this.w, h: this.h, img: cloneImageData(this.img), mask: this.mask && cloneImageData(this.mask), sel: this._sel, fl: this.floating,
      depth: this.depth, palette: this.palette, trans: this.trans, maskEdit: this.maskEdit, maskView: this.maskView };
  }
  restore(s) {
    const resized = s.w !== this.w || s.h !== this.h;
    this.w = s.w; this.h = s.h; this.img = cloneImageData(s.img); this.mask = s.mask ? cloneImageData(s.mask) : null;
    this.sel = s.sel; this.floating = s.fl; this.depth = s.depth; this.palette = s.palette; this.trans = s.trans || null;
    this.maskEdit = s.maskEdit && !!this.mask; this.maskView = s.maskView; this.maskChanged();
    this.refresh(); if (resized) this.views.forEach(v => { v.layout(); if (!v.win.max) v.fitWindow(); });
  }
  beginFull(label) { if (this._tx) this.end(); this._ftx = { label, B: this.snapshot() }; }
  endFull() {
    const f = this._ftx; if (!f) return; this._ftx = null;
    const A = this.snapshot();
    this.pushUndo({ kind: 'f', label: f.label, B: f.B, A, bytes: f.B.img.data.length + A.img.data.length + (A.mask ? A.mask.data.length * 2 : 0) });
  }
  pushUndo(e) {
    this.undo.push(e); this.redo.length = 0;
    if (e.kind === 'f' || e.before || e.flB !== e.flA) this.setDirty(true); else bus.emit('title', this);
    const levels = Math.max(1, app.prefs.undoLevels | 0), mem = app.prefs.undoMB * 1048576;
    let total = 0; for (const u of this.undo) total += u.bytes;
    while (this.undo.length > levels || (total > mem && this.undo.length > 1)) total -= this.undo.shift().bytes;
    bus.emit('undo', this);
  }
  applyEntry(e, after) {
    if (e.kind === 'f') { this.restore(after ? e.A : e.B); return; }
    const t = e.buf === 'mask' ? this.mask : this.img;
    if (e.before && t) pasteBuf(t.data, this.w, e.x, e.y, e.w, e.h, after ? e.after : e.before);
    this.sel = after ? e.selA : e.selB; this.floating = after ? e.flA : e.flB;
    if (e.buf === 'mask') this.maskChanged();
    if (e.before) this.refresh({ x: e.x, y: e.y, w: e.w, h: e.h }); else this.redraw();
  }
  undoStep() {
    if (this._tx) { this.cancel(); return; }
    const e = this.undo.pop(); if (!e) return;
    this.applyEntry(e, false); this.redo.push(e); if (e.kind === 'f' || e.before) this.setDirty(true); bus.emit('undo', this);
  }
  redoStep() {
    const e = this.redo.pop(); if (!e) return;
    this.applyEntry(e, true); this.undo.push(e); if (e.kind === 'f' || e.before) this.setDirty(true); bus.emit('undo', this);
  }
  setDirty(v) { this.dirty = v; bus.emit('title', this); }

  // ------------------------------------------------ Schwebende Auswahl
  floatSel(cutColor) {
    const s = this._sel; if (!s || this.floating) return;
    const t = this.target, d = t.data, W = this.w, H = this.h, fi = new ImageData(s.w, s.h), fd = fi.data;
    if (cutColor && t === this.mask) cutColor = grayOf(cutColor);
    for (let y = 0; y < s.h; y++) {
      const iy = s.y + y; if (iy < 0 || iy >= H) continue;
      for (let x = 0; x < s.w; x++) {
        const ix = s.x + x; if (ix < 0 || ix >= W) continue;
        const m = s.mask[y * s.w + x]; if (!m) continue;
        const i = (iy * W + ix) * 4, o = (y * s.w + x) * 4;
        fd[o] = d[i]; fd[o + 1] = d[i + 1]; fd[o + 2] = d[i + 2]; fd[o + 3] = m;
        if (cutColor) { const a = m / 255; d[i] += (cutColor[0] - d[i]) * a; d[i + 1] += (cutColor[1] - d[i + 1]) * a; d[i + 2] += (cutColor[2] - d[i + 2]) * a; }
      }
    }
    this.floating = { img: fi, x: s.x, y: s.y };
    if (cutColor) this.refresh(s.clipRect(W, H) || undefined); else this.redraw();
  }
  setFloating(img, x, y) { if (this.target === this.img) this.snapImage(img); this.floating = { img, x, y }; this.sel = Selection.fromAlpha(img, x, y); this.redraw(); }
  moveFloating(f0, s0, dx, dy) {
    this.floating = { img: f0.img, x: f0.x + dx, y: f0.y + dy, cv: f0.cv };
    this.sel = s0.translate(dx, dy); this.redraw();
  }
  defloat() {
    const f = this.floating; if (!f) return; this.floating = null;
    const t = this.target, d = t.data, W = this.w, H = this.h, fd = f.img.data, fw = f.img.width, fh = f.img.height;
    const mw = (this.mask && !this.maskEdit) ? this.mask.data : null, gray = t === this.mask;
    for (let y = 0; y < fh; y++) {
      const iy = f.y + y; if (iy < 0 || iy >= H) continue;
      for (let x = 0; x < fw; x++) {
        const ix = f.x + x; if (ix < 0 || ix >= W) continue;
        const o = (y * fw + x) * 4; let a = fd[o + 3]; if (!a) continue;
        const i = (iy * W + ix) * 4; if (mw) a = a * mw[i] / 255;
        const k = a / 255; let r = fd[o], g = fd[o + 1], b = fd[o + 2];
        if (gray) r = g = b = luma(r, g, b);
        d[i] += (r - d[i]) * k; d[i + 1] += (g - d[i + 1]) * k; d[i + 2] += (b - d[i + 2]) * k;
      }
    }
    if (gray) this.maskChanged();
    this.refresh({ x: f.x, y: f.y, w: fw, h: fh });
  }
  defloatTx() { if (!this.floating) return; this.begin(T('Verankern|Defloat')); this.end(); }

  // ------------------------------------------------ Effekte auf Auswahlbereich
  // fn(srcImageData, info) -> ImageData gleicher Größe; Quelle ist der Zustand vor der Transaktion.
  // keepTrans: transparente Pixel bleiben unverändert (Farb- und Filterfunktionen); false bei Verformungen, Spiegeln, Löschen
  applyEffect(fn, pad = 0, keepTrans = true) {
    const r = this.effectRect(); if (!r) return;
    const W = this.w, H = this.h, src = this.before;
    const px = Math.max(0, r.x - pad), py = Math.max(0, r.y - pad);
    const pw = Math.min(W, r.x + r.w + pad) - px, ph = Math.min(H, r.y + r.h + pad) - py;
    const region = new ImageData(cropBuf(src, W, px, py, pw, ph), pw, ph);
    const out = fn(region, { x: px, y: py, W, H, rect: r }).data;
    const t = this.target.data, wts = this.weights(), gray = this.target === this.mask, key = keepTrans && !gray ? keyOf(this.trans) : -1;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const p = y * W + x, i = p * 4, o = ((y - py) * pw + (x - px)) * 4;
      let a = wts ? wts[p] : 255;
      if (key >= 0 && (src[i] << 16 | src[i + 1] << 8 | src[i + 2]) === key) a = 0;
      let nr = out[o], ng = out[o + 1], nb = out[o + 2];
      if (gray) nr = ng = nb = luma(nr, ng, nb);
      if (a === 255) { t[i] = nr; t[i + 1] = ng; t[i + 2] = nb; }
      else if (a === 0) { t[i] = src[i]; t[i + 1] = src[i + 1]; t[i + 2] = src[i + 2]; }
      else { const k = a / 255; t[i] = src[i] + (nr - src[i]) * k; t[i + 1] = src[i + 1] + (ng - src[i + 1]) * k; t[i + 2] = src[i + 2] + (nb - src[i + 2]) * k; }
    }
    if (gray) this.maskChanged();
    this.refresh(r);
  }
  // Geometrische Operation auf das ganze Bild (und die Maske)
  transform(label, fn, keepSel = false, after = null) {
    this.beginFull(label); this.defloat();
    const ni = fn(this.img, false), nm = this.mask ? fn(this.mask, true) : null;
    const resized = ni.width !== this.w || ni.height !== this.h;
    this.img = ni; this.mask = nm; this.w = ni.width; this.h = ni.height;
    if (!keepSel || resized) this.sel = null;
    if (after) after(this);
    this.snapRect(0, 0, this.w, this.h);
    this.maskChanged(); this.refresh(); if (resized) this.views.forEach(v => { v.layout(); if (!v.win.max) v.fitWindow(); });
    this.endFull(); bus.emit('title', this);
  }
  setTrans(key, label) {
    this.beginFull(label); this.defloat();
    this.trans = key ? key.slice(0, 3) : null; if (key) this.transView = true;
    this.refresh(); this.endFull(); bus.emit('title', this);
  }
  setTransView(on) { this.transView = !!on; this.refresh(); bus.emit('title', this); }
  setMask(m, label) {
    this.beginFull(label); this.defloat();
    this.mask = m; if (!m) this.maskEdit = false; else this.maskView = this.maskView || false;
    this.maskChanged(); this.refresh(); this.endFull(); bus.emit('title', this);
  }
  maskOverlay() {
    if (this._ovl || !this.mask) return this._ovl;
    const id = new ImageData(this.w, this.h), s = this.mask.data, d = id.data;
    for (let i = 0; i < s.length; i += 4) { d[i] = 255; d[i + 3] = (255 - s[i]) * 0.55; }
    return this._ovl = canvasFromImageData(id);
  }
  // Bild ohne schwebende Auswahl (für Speichern/Kopieren): zusammengesetzte Kopie
  composite() {
    const out = cloneImageData(this.img), f = this.floating;
    if (!f || this.maskEdit) return out;
    const d = out.data, fd = f.img.data, fw = f.img.width;
    for (let y = 0; y < f.img.height; y++) for (let x = 0; x < fw; x++) {
      const ix = f.x + x, iy = f.y + y; if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) continue;
      const o = (y * fw + x) * 4, a = fd[o + 3] / 255; if (!a) continue;
      const i = (iy * this.w + ix) * 4;
      d[i] += (fd[o] - d[i]) * a; d[i + 1] += (fd[o + 1] - d[i + 1]) * a; d[i + 2] += (fd[o + 2] - d[i + 2]) * a;
    }
    return out;
  }
  depthLabel() {
    const d = this.depth;
    return d === 1 ? T('2 Farben|2 Colors') : d === 4 ? T('16 Farben|16 Colors') : d === 'gray' ? T('256 Graustufen|256 Greys')
      : d === 8 ? T('256 Farben|256 Colors') : d === 15 ? T('32 K Farben|32K Colors') : d === 16 ? T('64 K Farben|64K Colors') : T('16 Millionen|16 Million');
  }
}
