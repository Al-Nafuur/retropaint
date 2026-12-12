'use strict';
// ---------------------------------------------------------------- Auswahl (Maske mit Begrenzungsrahmen)
class Selection {
  constructor(x, y, w, hh, mask) { this.x = x; this.y = y; this.w = w; this.h = hh; this.mask = mask; this._path = null; }
  static rect(x, y, w, hh) { return new Selection(x, y, w, hh, new Uint8Array(w * hh).fill(255)); }
  static fromFull(f, W, H) {
    let x0 = W, y0 = -1, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      const o = y * W; let l = -1;
      for (let x = 0; x < W; x++) if (f[o + x]) { l = x; break; }
      if (l < 0) continue;
      let r = l; for (let x = W - 1; x > l; x--) if (f[o + x]) { r = x; break; }
      if (l < x0) x0 = l; if (r > x1) x1 = r; if (y0 < 0) y0 = y; y1 = y;
    }
    if (x1 < 0) return null;
    const w = x1 - x0 + 1, hh = y1 - y0 + 1, m = new Uint8Array(w * hh);
    for (let y = 0; y < hh; y++) m.set(f.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
    return new Selection(x0, y0, w, hh, m);
  }
  static fromAlpha(img, x, y) {
    const m = new Uint8Array(img.width * img.height), d = img.data;
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
    return new Selection(x, y, img.width, img.height, m);
  }
  at(px, py) { px = Math.floor(px) - this.x; py = Math.floor(py) - this.y; if (px < 0 || py < 0 || px >= this.w || py >= this.h) return 0; return this.mask[py * this.w + px]; }
  translate(dx, dy) { const s = new Selection(this.x + dx, this.y + dy, this.w, this.h, this.mask); s._path = this._path; return s; }
  clipRect(W, H) {
    const x0 = Math.max(0, this.x), y0 = Math.max(0, this.y), x1 = Math.min(W, this.x + this.w), y1 = Math.min(H, this.y + this.h);
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  isEmpty() { const m = this.mask; for (let i = 0; i < m.length; i++) if (m[i]) return false; return true; }
  clipTo(W, H) {
    const r = this.clipRect(W, H); if (!r) return null;
    let s = this;
    if (r.x !== this.x || r.y !== this.y || r.w !== this.w || r.h !== this.h) {
      const m = new Uint8Array(r.w * r.h);
      for (let y = 0; y < r.h; y++) { const so = (r.y - this.y + y) * this.w + (r.x - this.x); m.set(this.mask.subarray(so, so + r.w), y * r.w); }
      s = new Selection(r.x, r.y, r.w, r.h, m);
    }
    return s.isEmpty() ? null : s;
  }
  toFull(W, H) {
    const f = new Uint8Array(W * H), r = this.clipRect(W, H); if (!r) return f;
    for (let y = 0; y < r.h; y++) { const so = (r.y - this.y + y) * this.w + (r.x - this.x); f.set(this.mask.subarray(so, so + r.w), (r.y + y) * W + r.x); }
    return f;
  }
  // Umriss als Pfad (lokale Koordinaten) für die "laufenden Ameisen"
  path() {
    if (this._path) return this._path;
    const p = new Path2D(), { w, h: hh, mask } = this;
    const ins = (x, y) => x >= 0 && y >= 0 && x < w && y < hh && mask[y * w + x] >= 128;
    for (let y = 0; y <= hh; y++) {
      let st = -1;
      for (let x = 0; x <= w; x++) {
        const e = x < w && ins(x, y - 1) !== ins(x, y);
        if (e && st < 0) st = x; else if (!e && st >= 0) { p.moveTo(st, y); p.lineTo(x, y); st = -1; }
      }
    }
    for (let x = 0; x <= w; x++) {
      let st = -1;
      for (let y = 0; y <= hh; y++) {
        const e = y < hh && ins(x - 1, y) !== ins(x, y);
        if (e && st < 0) st = y; else if (!e && st >= 0) { p.moveTo(x, st); p.lineTo(x, y); st = -1; }
      }
    }
    this._path = p; return p;
  }
}

function combineSel(cur, add, mode, W, H) {
  if (mode === 'replace' || (!cur && mode === 'add')) return add;
  if (!cur) return null;
  if (!add) return cur;
  const a = cur.toFull(W, H), b = add.toFull(W, H);
  if (mode === 'add') { for (let i = 0; i < a.length; i++) if (b[i] > a[i]) a[i] = b[i]; }
  else { for (let i = 0; i < a.length; i++) if (b[i]) a[i] = a[i] * (255 - b[i]) / 255; }
  return Selection.fromFull(a, W, H);
}
function invertSel(s, W, H) {
  const f = s ? s.toFull(W, H) : new Uint8Array(W * H);
  for (let i = 0; i < f.length; i++) f[i] = 255 - f[i];
  return Selection.fromFull(f, W, H);
}
function boxBlurF(a, w, hh, r) {
  const t = new Float32Array(w * hh), o = new Float32Array(w * hh), n = 2 * r + 1;
  for (let y = 0; y < hh; y++) {
    const row = y * w; let s = 0;
    for (let x = 0; x <= r && x < w; x++) s += a[row + x];
    for (let x = 0; x < w; x++) { t[row + x] = s / n; const xo = x - r, xi = x + r + 1; if (xo >= 0) s -= a[row + xo]; if (xi < w) s += a[row + xi]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = 0; y <= r && y < hh; y++) s += t[y * w + x];
    for (let y = 0; y < hh; y++) { o[y * w + x] = s / n; const yo = y - r, yi = y + r + 1; if (yo >= 0) s -= t[yo * w + x]; if (yi < hh) s += t[yi * w + x]; }
  }
  return o;
}
function featherSel(s, r) {
  if (!s || r <= 0) return s;
  const br = Math.max(1, Math.round(r / 3)), m = br * 3, w = s.w + 2 * m, hh = s.h + 2 * m;
  let a = new Float32Array(w * hh);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) a[(y + m) * w + x + m] = s.mask[y * s.w + x];
  for (let p = 0; p < 3; p++) a = boxBlurF(a, w, hh, br);
  const out = new Uint8Array(w * hh); for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i]);
  return new Selection(s.x - m, s.y - m, w, hh, out);
}
function morphSel(s, n, grow) {
  if (!s || n <= 0) return s;
  const m = grow ? n : 0, w = s.w + 2 * m, hh = s.h + 2 * m;
  let a = new Uint8Array(w * hh);
  for (let y = 0; y < s.h; y++) a.set(s.mask.subarray(y * s.w, (y + 1) * s.w), (y + m) * w + m);
  const pass = (src, horiz) => {
    const out = new Uint8Array(w * hh), L = horiz ? w : hh, lines = horiz ? hh : w;
    for (let l = 0; l < lines; l++) for (let p = 0; p < L; p++) {
      let v = grow ? 0 : 255;
      for (let k = -n; k <= n; k++) {
        const q = p + k, val = (q < 0 || q >= L) ? 0 : src[horiz ? l * w + q : q * w + l];
        if (grow ? val > v : val < v) v = val;
      }
      out[horiz ? l * w + p : p * w + l] = v;
    }
    return out;
  };
  a = pass(a, true); a = pass(a, false);
  return new Selection(s.x - m, s.y - m, w, hh, a);
}
function rasterSel(bx, by, bw, bh, draw, aa) {
  bx = Math.floor(bx); by = Math.floor(by); bw = Math.max(1, Math.ceil(bw) + 2); bh = Math.max(1, Math.ceil(bh) + 2);
  const c = newCanvas(bw, bh), g = c.getContext('2d', { willReadFrequently: true });
  g.translate(-bx, -by); g.fillStyle = '#fff'; draw(g);
  const d = g.getImageData(0, 0, bw, bh).data, m = new Uint8Array(bw * bh);
  for (let i = 0; i < m.length; i++) { const a = d[i * 4 + 3]; m[i] = aa ? a : (a >= 128 ? 255 : 0); }
  return new Selection(bx, by, bw, bh, m);
}
// Geometrie für Rechteck/Quadrat/Ellipse/Kreis (Ellipse und Kreis vom Mittelpunkt aus)
function shapeGeom(type, x0, y0, x1, y1) {
  let dx = x1 - x0, dy = y1 - y0;
  if (type === 'square' || type === 'circle') { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = (dx < 0 ? -1 : 1) * m; dy = (dy < 0 ? -1 : 1) * m; }
  if (type === 'rect' || type === 'square') return { kind: 'rect', x: Math.min(x0, x0 + dx), y: Math.min(y0, y0 + dy), w: Math.abs(dx), h: Math.abs(dy) };
  return { kind: 'ellipse', cx: x0, cy: y0, rx: Math.abs(dx), ry: Math.abs(dy) };
}
function shapeSel(type, x0, y0, x1, y1, aa) {
  const g = shapeGeom(type, Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1));
  if (g.kind === 'rect') return g.w >= 1 && g.h >= 1 ? Selection.rect(g.x, g.y, g.w, g.h) : null;
  if (g.rx < 0.5 || g.ry < 0.5) return null;
  return rasterSel(g.cx - g.rx - 1, g.cy - g.ry - 1, g.rx * 2 + 2, g.ry * 2 + 2, c => { c.beginPath(); c.ellipse(g.cx, g.cy, g.rx, g.ry, 0, 0, Math.PI * 2); c.fill(); }, aa);
}
function polySel(pts, aa) {
  if (pts.length < 3) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return rasterSel(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2, c => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.closePath(); c.fill('evenodd'); }, aa);
}
// Farbvergleich für Zauberstab / Füllen / Farbe ersetzen (Toleranz 0..200)
function matchFn(mode, tol, ref) {
  const [r0, g0, b0] = ref;
  if (mode === 'none') return () => true;
  if (mode === 'hue') {
    const h0 = rgbToHsl(r0, g0, b0)[0] * 255;
    return (r, g, b) => { let d = Math.abs(rgbToHsl(r, g, b)[0] * 255 - h0); if (d > 127.5) d = 255 - d; return d <= tol; };
  }
  if (mode === 'bright') { const l0 = luma(r0, g0, b0); return (r, g, b) => Math.abs(luma(r, g, b) - l0) <= tol; }
  return (r, g, b) => (Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(b - b0)) / 3 <= tol;
}
function floodMask(data, W, H, x0, y0, match, limit) {
  const m = new Uint8Array(W * H);
  const ok = p => { if (limit && !limit[p]) return false; const i = p * 4; return match(data[i], data[i + 1], data[i + 2]); };
  const stack = [x0, y0];
  while (stack.length) {
    const y = stack.pop(), x = stack.pop(), row = y * W;
    if (m[row + x] || !ok(row + x)) continue;
    let l = x; while (l > 0 && !m[row + l - 1] && ok(row + l - 1)) l--;
    let r = x; while (r < W - 1 && !m[row + r + 1] && ok(row + r + 1)) r++;
    for (let i = l; i <= r; i++) m[row + i] = 255;
    for (const ny of [y - 1, y + 1]) {
      if (ny < 0 || ny >= H) continue;
      let run = false;
      for (let i = l; i <= r; i++) {
        const q = ny * W + i, can = !m[q] && ok(q);
        if (can && !run) { stack.push(i, ny); run = true; } else if (!can) run = false;
      }
    }
  }
  return m;
}
