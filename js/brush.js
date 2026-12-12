'use strict';
// ---------------------------------------------------------------- Pinselspitzen, Papiertexturen, Malstriche
const BRUSH_SHAPES = [['round', 'Rund|Round'], ['square', 'Quadratisch|Square'], ['slashL', 'Schrägstrich rechts (/)|Right slash (/)'],
  ['slashR', 'Schrägstrich links (\\)|Left slash (\\)'], ['horiz', 'Horizontal|Horizontal'], ['vert', 'Vertikal|Vertical']];
const _tipCache = new Map();
function makeTip(shape, size, hardness) {
  const key = shape + ':' + size + ':' + hardness; let t = _tipCache.get(key); if (t) return t;
  const s = Math.max(1, Math.round(size)), a = new Float32Array(s * s), r = s / 2, hd = clamp(hardness / 100, 0, 1);
  const th = Math.max(0.75, s / 8);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = x + 0.5 - r, dy = y + 0.5 - r; let d;
    switch (shape) {
      case 'square': d = Math.max(Math.abs(dx), Math.abs(dy)) / r; break;
      case 'slashL': d = Math.max(Math.abs(dx + dy) / Math.SQRT2 / th, Math.abs(dx - dy) / Math.SQRT2 / r); break;
      case 'slashR': d = Math.max(Math.abs(dx - dy) / Math.SQRT2 / th, Math.abs(dx + dy) / Math.SQRT2 / r); break;
      case 'horiz': d = Math.max(Math.abs(dx) / r, Math.abs(dy) / th); break;
      case 'vert': d = Math.max(Math.abs(dy) / r, Math.abs(dx) / th); break;
      default: d = Math.hypot(dx, dy) / r;
    }
    a[y * s + x] = d > 1 ? 0 : (d <= hd || hd >= 1) ? 1 : (1 - d) / (1 - hd);
  }
  if (s <= 2) a.fill(1);
  t = { s, a }; if (_tipCache.size > 64) _tipCache.clear(); _tipCache.set(key, t); return t;
}

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function valueNoise(S, cell, rnd) {
  const n = Math.max(1, S / cell | 0), g = new Float32Array(n * n).map(() => rnd()), out = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy);
    let fx = gx - x0, fy = gy - y0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = g[(y0 % n) * n + x0 % n], b = g[(y0 % n) * n + (x0 + 1) % n], c = g[((y0 + 1) % n) * n + x0 % n], d = g[((y0 + 1) % n) * n + (x0 + 1) % n];
    out[y * S + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
  return out;
}
const PAPERS = [['none', 'Keine|None'], ['canvas', 'Leinwand|Canvas'], ['coarse', 'Grobes Papier|Coarse Paper'], ['fine', 'Feines Papier|Fine Paper'],
  ['sand', 'Sandpapier|Sandpaper'], ['brick', 'Ziegel|Bricks'], ['pebbles', 'Kiesel|Pebbles'], ['weave', 'Geflecht|Weave']];
const _paperCache = {};
function paperTile(id) {
  if (!id || id === 'none') return null;
  if (_paperCache[id]) return _paperCache[id];
  const S = 128, t = new Float32Array(S * S), rnd = mulberry32(id.length * 7919 + id.charCodeAt(0));
  if (id === 'canvas') {
    const nz = valueNoise(S, 4, rnd);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = ((x >> 2) + (y >> 2)) & 1 ? Math.sin(Math.PI * ((y & 3) + 0.5) / 4) : Math.sin(Math.PI * ((x & 3) + 0.5) / 4);
      t[y * S + x] = 0.25 + 0.6 * v + 0.15 * nz[y * S + x];
    }
  } else if (id === 'coarse') {
    const a = valueNoise(S, 16, rnd), b = valueNoise(S, 4, rnd);
    for (let i = 0; i < t.length; i++) t[i] = clamp((0.6 * a[i] + 0.4 * b[i] - 0.25) * 1.8, 0.05, 1);
  } else if (id === 'fine') {
    const a = valueNoise(S, 4, rnd);
    for (let i = 0; i < t.length; i++) t[i] = clamp(0.35 + 0.4 * a[i] + 0.3 * rnd(), 0, 1);
  } else if (id === 'sand') {
    for (let i = 0; i < t.length; i++) t[i] = rnd() < 0.55 ? 1 : 0.1 + 0.3 * rnd();
  } else if (id === 'brick') {
    const nz = valueNoise(S, 8, rnd);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const row = y >> 4, xo = (x + (row & 1) * 16) & 31, mortar = (y & 15) < 2 || xo < 2;
      t[y * S + x] = mortar ? 0.08 : 0.75 + 0.25 * nz[y * S + x];
    }
  } else if (id === 'pebbles') {
    const pts = Array.from({ length: 48 }, () => [rnd() * S, rnd() * S]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let d1 = 1e9, d2 = 1e9;
      for (const p of pts) for (let oy = -S; oy <= S; oy += S) for (let ox = -S; ox <= S; ox += S) {
        const d = Math.hypot(x - p[0] - ox, y - p[1] - oy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      t[y * S + x] = clamp((d2 - d1) / 6, 0.05, 1);
    }
  } else if (id === 'weave') {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const a = Math.sin((x + y) * Math.PI / 8), b = Math.sin((x - y) * Math.PI / 8);
      t[y * S + x] = 0.2 + 0.8 * Math.abs(((x + y) >> 3) & 1 ? a : b);
    }
  }
  return _paperCache[id] = t;
}

// Malstrich: Abdeckung je Pixel (Maximum), Farbe wird gegen den Ausgangszustand gemischt
class BrushStroke {
  constructor(doc, P) {
    this.doc = doc; this.P = P; this.W = doc.w; this.H = doc.h; this.data = doc.target.data; this.base = doc.before;
    this.cov = new Float32Array(this.W * this.H); this.wts = doc.weights(); this.dirty = null; this.since = 0; this.last = null;
    this.spacing = Math.max(1, P.tip.s * P.step);
  }
  start(x, y) {
    this.last = { x, y }; this.dab(x, y);
    if (this.P.kind === 'air') this.timer = setInterval(() => { this.dab(this.last.x, this.last.y); const r = this.flush(); if (r) this.doc.refresh(r); }, 45);
  }
  to(x, y) {
    const l = this.last, dx = x - l.x, dy = y - l.y, d = Math.hypot(dx, dy); if (d === 0) return;
    let pos = this.spacing - this.since;
    while (pos <= d) { this.dab(l.x + dx * pos / d, l.y + dy * pos / d); pos += this.spacing; }
    this.since = d - (pos - this.spacing); this.last = { x, y };
  }
  end() { clearInterval(this.timer); }
  flush() { const r = this.dirty; this.dirty = null; return r; }
  mark(x0, y0, x1, y1) {
    const d = this.dirty;
    if (!d) this.dirty = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    else { const nx = Math.min(d.x, x0), ny = Math.min(d.y, y0); this.dirty = { x: nx, y: ny, w: Math.max(d.x + d.w, x1) - nx, h: Math.max(d.y + d.h, y1) - ny }; }
  }
  dab(cx, cy) {
    const P = this.P, tip = P.tip, s = tip.s, W = this.W, H = this.H;
    const x0 = Math.round(cx - s / 2), y0 = Math.round(cy - s / 2);
    const xa = Math.max(0, x0), ya = Math.max(0, y0), xb = Math.min(W, x0 + s), yb = Math.min(H, y0 + s);
    if (xa >= xb || ya >= yb) return;
    const cov = this.cov, air = P.kind === 'air';
    for (let y = ya; y < yb; y++) {
      const tr = (y - y0) * s - x0;
      for (let x = xa; x < xb; x++) {
        let v = tip.a[tr + x]; if (v <= 0) continue;
        if (P.density < 1 && Math.random() > P.density) continue;
        const p = y * W + x;
        if (air) { const c = cov[p]; v = c + v * P.rate * (1 - c); cov[p] = v; }
        else { if (v <= cov[p]) continue; cov[p] = v; }
        this.px(p, x, y, v);
      }
    }
    this.mark(xa, ya, xb, yb);
  }
  px(p, x, y, v) {
    const P = this.P; let a = v * P.opacity;
    if (this.wts) a *= this.wts[p] / 255;
    if (P.paper) a *= P.paper[(y & 127) * 128 + (x & 127)];
    if (a <= 0) return;
    const i = p * 4, b = this.base, d = this.data; let r, g, bl;
    if (P.kind === 'clone') {
      const sx = x + P.ox, sy = y + P.oy; if (sx < 0 || sy < 0 || sx >= this.W || sy >= this.H) return;
      const j = (sy * this.W + sx) * 4; r = b[j]; g = b[j + 1]; bl = b[j + 2];
    } else {
      if (P.kind === 'replace' && !P.match(b[i], b[i + 1], b[i + 2])) return;
      r = P.color[0]; g = P.color[1]; bl = P.color[2];
    }
    d[i] = b[i] + (r - b[i]) * a; d[i + 1] = b[i + 1] + (g - b[i + 1]) * a; d[i + 2] = b[i + 2] + (bl - b[i + 2]) * a;
  }
}

const RETOUCH_MODES = [['lighten', 'RGB aufhellen|Lighten RGB'], ['darken', 'RGB abdunkeln|Darken RGB'], ['soften', 'Weichzeichnen|Soften'],
  ['sharpen', 'Schärfen|Sharpen'], ['emboss', 'Prägen|Emboss'], ['smudge', 'Verwischen|Smudge'], ['push', 'Schieben|Push'],
  ['dodge', 'Abwedeln|Dodge'], ['burn', 'Nachbelichten|Burn'], ['satup', 'Sättigung erhöhen|Saturation Up'], ['satdown', 'Sättigung verringern|Saturation Down'],
  ['hueup', 'Farbton erhöhen|Hue Up'], ['huedown', 'Farbton verringern|Hue Down'], ['lightup', 'Helligkeit erhöhen|Lightness Up'], ['lightdown', 'Helligkeit verringern|Lightness Down']];

// Retuschieren wirkt direkt und kumulativ auf das aktuelle Bild
class RetouchStroke extends BrushStroke {
  constructor(doc, P) { super(doc, P); this.cov = null; this.pick = null; }
  dab(cx, cy) {
    const P = this.P, tip = P.tip, s = tip.s, W = this.W, H = this.H, d = this.data, mode = P.mode;
    const x0 = Math.round(cx - s / 2), y0 = Math.round(cy - s / 2);
    const xa = Math.max(0, x0), ya = Math.max(0, y0), xb = Math.min(W, x0 + s), yb = Math.min(H, y0 + s);
    if (xa >= xb || ya >= yb) return;
    const sx = Math.max(0, xa - 1), sy = Math.max(0, ya - 1), sw = Math.min(W, xb + 1) - sx, sh = Math.min(H, yb + 1) - sy;
    const src = cropBuf(d, W, sx, sy, sw, sh);
    const S = (x, y, c) => src[((clamp(y, sy, sy + sh - 1) - sy) * sw + clamp(x, sx, sx + sw - 1) - sx) * 4 + c];
    const smear = mode === 'smudge' || mode === 'push';
    if (smear && !this.pick) {
      this.pick = new Float32Array(s * s * 3);
      for (let ty = 0; ty < s; ty++) for (let tx = 0; tx < s; tx++) for (let c = 0; c < 3; c++) this.pick[(ty * s + tx) * 3 + c] = S(x0 + tx, y0 + ty, c);
    }
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
      const v = tip.a[(y - y0) * s + x - x0]; if (v <= 0) continue;
      if (P.density < 1 && Math.random() > P.density) continue;
      const p = y * W + x; let k = v * P.opacity;
      if (this.wts) k *= this.wts[p] / 255;
      if (P.paper) k *= P.paper[(y & 127) * 128 + (x & 127)];
      if (k <= 0) continue;
      const i = p * 4, r = S(x, y, 0), g = S(x, y, 1), b = S(x, y, 2); let nr = r, ng = g, nb = b;
      switch (mode) {
        case 'lighten': nr = r + 32; ng = g + 32; nb = b + 32; k *= 0.5; break;
        case 'darken': nr = r - 32; ng = g - 32; nb = b - 32; k *= 0.5; break;
        case 'soften': case 'sharpen': {
          let ar = 0, ag = 0, ab = 0;
          for (let j = -1; j <= 1; j++) for (let q = -1; q <= 1; q++) { ar += S(x + q, y + j, 0); ag += S(x + q, y + j, 1); ab += S(x + q, y + j, 2); }
          ar /= 9; ag /= 9; ab /= 9;
          if (mode === 'soften') { nr = ar; ng = ag; nb = ab; } else { nr = r + (r - ar) * 1.5; ng = g + (g - ag) * 1.5; nb = b + (b - ab) * 1.5; k *= 0.6; }
          break;
        }
        case 'emboss': {
          const e = 128 + luma(S(x + 1, y + 1, 0), S(x + 1, y + 1, 1), S(x + 1, y + 1, 2)) - luma(S(x - 1, y - 1, 0), S(x - 1, y - 1, 1), S(x - 1, y - 1, 2));
          nr = ng = nb = e; break;
        }
        case 'smudge': case 'push': { const pi = ((y - y0) * s + x - x0) * 3; nr = this.pick[pi]; ng = this.pick[pi + 1]; nb = this.pick[pi + 2]; k *= 0.8; break; }
        case 'dodge': { const l = luma(r, g, b) / 255, f = 0.2 * (0.3 + l); nr = r + (255 - r) * f; ng = g + (255 - g) * f; nb = b + (255 - b) * f; break; }
        case 'burn': { const l = luma(r, g, b) / 255, f = 0.2 * (1.3 - l); nr = r * (1 - f); ng = g * (1 - f); nb = b * (1 - f); break; }
        default: {
          let [hh, ss, ll] = rgbToHsl(r, g, b);
          if (mode === 'satup') ss = Math.min(1, ss + 0.08); else if (mode === 'satdown') ss = Math.max(0, ss - 0.08);
          else if (mode === 'hueup') hh += 0.02; else if (mode === 'huedown') hh -= 0.02;
          else if (mode === 'lightup') ll = Math.min(1, ll + 0.05); else if (mode === 'lightdown') ll = Math.max(0, ll - 0.05);
          [nr, ng, nb] = hslToRgb(hh, ss, ll);
        }
      }
      d[i] = r + (nr - r) * k; d[i + 1] = g + (ng - g) * k; d[i + 2] = b + (nb - b) * k;
    }
    if (mode === 'smudge') {
      for (let ty = 0; ty < s; ty++) for (let tx = 0; tx < s; tx++) {
        const x = x0 + tx, y = y0 + ty; if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = (y * W + x) * 4, pi = (ty * s + tx) * 3;
        for (let c = 0; c < 3; c++) this.pick[pi + c] += (d[i + c] - this.pick[pi + c]) * 0.25;
      }
    }
    this.mark(xa, ya, xb, yb);
  }
}
