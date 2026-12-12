'use strict';
// ---------------------------------------------------------------- Filter, Verformungen, Farbanpassungen
function convolve(src, k, n, div = 1, bias = 0, opt = {}) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data, r = n >> 1;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let sr = 0, sg = 0, sb = 0;
    for (let j = 0; j < n; j++) {
      const yy = clamp(y + j - r, 0, hh - 1);
      for (let i = 0; i < n; i++) {
        const kv = k[j * n + i]; if (!kv) continue;
        const p = (yy * w + clamp(x + i - r, 0, w - 1)) * 4; sr += s[p] * kv; sg += s[p + 1] * kv; sb += s[p + 2] * kv;
      }
    }
    sr = sr / div + bias; sg = sg / div + bias; sb = sb / div + bias;
    if (opt.abs) { sr = Math.abs(sr); sg = Math.abs(sg); sb = Math.abs(sb); }
    if (opt.invert) { sr = 255 - sr; sg = 255 - sg; sb = 255 - sb; }
    const q = (y * w + x) * 4; o[q] = sr; o[q + 1] = sg; o[q + 2] = sb; o[q + 3] = 255;
  }
  return out;
}
function mapPixels(src, f) {
  const out = new ImageData(src.width, src.height), s = src.data, o = out.data;
  for (let i = 0; i < s.length; i += 4) { const c = f(s[i], s[i + 1], s[i + 2]); o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; o[i + 3] = 255; }
  return out;
}
function lutImg(src, lr, lg, lb) {
  const out = new ImageData(src.width, src.height), s = src.data, o = out.data; lg = lg || lr; lb = lb || lr;
  for (let i = 0; i < s.length; i += 4) { o[i] = lr[s[i]]; o[i + 1] = lg[s[i + 1]]; o[i + 2] = lb[s[i + 2]]; o[i + 3] = 255; }
  return out;
}
const makeLut = f => { const l = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) l[i] = Math.round(f(i)); return l; };
function gaussImg(src, radius) {
  const sigma = Math.max(0.3, radius / 2), r = Math.ceil(sigma * 3), k = [];
  let sum = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); sum += v; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const { width: w, height: hh, data: s } = src, t = new Float32Array(w * hh * 3), out = new ImageData(w, hh), o = out.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let a = 0, b = 0, c = 0;
    for (let i = -r; i <= r; i++) { const p = (y * w + clamp(x + i, 0, w - 1)) * 4, kv = k[i + r]; a += s[p] * kv; b += s[p + 1] * kv; c += s[p + 2] * kv; }
    const q = (y * w + x) * 3; t[q] = a; t[q + 1] = b; t[q + 2] = c;
  }
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let a = 0, b = 0, c = 0;
    for (let i = -r; i <= r; i++) { const p = (clamp(y + i, 0, hh - 1) * w + x) * 3, kv = k[i + r]; a += t[p] * kv; b += t[p + 1] * kv; c += t[p + 2] * kv; }
    const q = (y * w + x) * 4; o[q] = a; o[q + 1] = b; o[q + 2] = c; o[q + 3] = 255;
  }
  return out;
}
function motionBlurImg(src, angle, len) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data;
  const a = angle * Math.PI / 180, dx = Math.cos(a), dy = -Math.sin(a), n = Math.max(1, Math.round(len));
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let t = 0; t < n; t++) {
      const p = (clamp(Math.round(y + dy * (t - n / 2)), 0, hh - 1) * w + clamp(Math.round(x + dx * (t - n / 2)), 0, w - 1)) * 4;
      r += s[p]; g += s[p + 1]; b += s[p + 2];
    }
    const q = (y * w + x) * 4; o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n; o[q + 3] = 255;
  }
  return out;
}
function unsharpImg(src, radius, strength, clip) {
  const bl = gaussImg(src, radius).data, s = src.data, out = new ImageData(src.width, src.height), o = out.data, k = strength / 100;
  for (let i = 0; i < s.length; i += 4) {
    for (let c = 0; c < 3; c++) { const d = s[i + c] - bl[i + c]; o[i + c] = Math.abs(d) >= clip ? s[i + c] + d * k : s[i + c]; }
    o[i + 3] = 255;
  }
  return out;
}
function medianImg(src, n, thresh = 0) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data, r = n >> 1, half = (n * n) >> 1;
  const hist = [new Int32Array(256), new Int32Array(256), new Int32Array(256)], med = [0, 0, 0], lt = [0, 0, 0];
  const add = (p, d) => { for (let c = 0; c < 3; c++) { const v = s[p + c]; hist[c][v] += d; if (v < med[c]) lt[c] += d; } };
  for (let y = 0; y < hh; y++) {
    for (let c = 0; c < 3; c++) { hist[c].fill(0); med[c] = 0; lt[c] = 0; }
    for (let j = -r; j <= r; j++) { const yy = clamp(y + j, 0, hh - 1); for (let i = -r; i <= r; i++) add((yy * w + clamp(i, 0, w - 1)) * 4, 1); }
    for (let x = 0; x < w; x++) {
      if (x > 0) {
        const xo = clamp(x - r - 1, 0, w - 1), xn = clamp(x + r, 0, w - 1);
        for (let j = -r; j <= r; j++) { const yy = clamp(y + j, 0, hh - 1); add((yy * w + xo) * 4, -1); add((yy * w + xn) * 4, 1); }
      }
      const q = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const H = hist[c];
        while (lt[c] > half) { med[c]--; lt[c] -= H[med[c]]; }
        while (lt[c] + H[med[c]] <= half) { lt[c] += H[med[c]]; med[c]++; }
        o[q + c] = thresh && Math.abs(s[q + c] - med[c]) < thresh ? s[q + c] : med[c];
      }
      o[q + 3] = 255;
    }
  }
  return out;
}
function morphImg(src, grow) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const q = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let v = grow ? 0 : 255;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const p = (clamp(y + j, 0, hh - 1) * w + clamp(x + i, 0, w - 1)) * 4 + c;
        if (grow ? s[p] > v : s[p] < v) v = s[p];
      }
      o[q + c] = v;
    }
    o[q + 3] = 255;
  }
  return out;
}
function embossVal(s, w, hh, x, y) {
  const a = (clamp(y - 1, 0, hh - 1) * w + clamp(x - 1, 0, w - 1)) * 4, b = (clamp(y + 1, 0, hh - 1) * w + clamp(x + 1, 0, w - 1)) * 4;
  return 128 + luma(s[b], s[b + 1], s[b + 2]) - luma(s[a], s[a + 1], s[a + 2]);
}
function embossImg(src, color) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const e = embossVal(s, w, hh, x, y), q = (y * w + x) * 4;
    if (color) { o[q] = color[0] * e / 128; o[q + 1] = color[1] * e / 128; o[q + 2] = color[2] * e / 128; }
    else o[q] = o[q + 1] = o[q + 2] = e;
    o[q + 3] = 255;
  }
  return out;
}
function mosaicImg(src, bw, bh) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data;
  for (let by = 0; by < hh; by += bh) for (let bx = 0; bx < w; bx += bw) {
    let r = 0, g = 0, b = 0, n = 0; const ex = Math.min(w, bx + bw), ey = Math.min(hh, by + bh);
    for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) { const p = (y * w + x) * 4; r += s[p]; g += s[p + 1]; b += s[p + 2]; n++; }
    r /= n; g /= n; b /= n;
    for (let y = by; y < ey; y++) for (let x = bx; x < ex; x++) { const p = (y * w + x) * 4; o[p] = r; o[p + 1] = g; o[p + 2] = b; o[p + 3] = 255; }
  }
  return out;
}
function noiseImg(src, amount, uniform) {
  const out = new ImageData(src.width, src.height), s = src.data, o = out.data, a = amount * 2.55;
  for (let i = 0; i < s.length; i += 4) {
    if (uniform) { const n = (Math.random() * 2 - 1) * a; o[i] = s[i] + n; o[i + 1] = s[i + 1] + n; o[i + 2] = s[i + 2] + n; }
    else { o[i] = s[i] + (Math.random() * 2 - 1) * a; o[i + 1] = s[i + 1] + (Math.random() * 2 - 1) * a; o[i + 2] = s[i + 2] + (Math.random() * 2 - 1) * a; }
    o[i + 3] = 255;
  }
  return out;
}
function windImg(src, fromLeft, strength) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(new Uint8ClampedArray(s), w, hh), o = out.data;
  const maxL = Math.max(2, strength * 0.6), dir = fromLeft ? 1 : -1;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    if (Math.random() > strength / 150) continue;
    const p = (y * w + x) * 4, l = luma(s[p], s[p + 1], s[p + 2]), L = Math.round(Math.random() * maxL * (0.3 + l / 255));
    for (let k = 1; k <= L; k++) {
      const xx = x + dir * k; if (xx < 0 || xx >= w) break;
      const q = (y * w + xx) * 4, f = (1 - k / (L + 1)) * 0.6;
      if (luma(o[q], o[q + 1], o[q + 2]) < l) { o[q] += (s[p] - o[q]) * f; o[q + 1] += (s[p + 1] - o[q + 1]) * f; o[q + 2] += (s[p + 2] - o[q + 2]) * f; }
    }
  }
  return out;
}

// ------------------------------------------------ Verformungen über inverse Abbildung
function deformImg(src, map, bg, edge = 'bg') {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data;
  const cx = (w - 1) / 2, cy = (hh - 1) / 2, rx = Math.max(1, w / 2), ry = Math.max(1, hh / 2);
  const G = { w, h: hh, cx, cy, rx, ry };
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const q = (y * w + x) * 4, m = map(x, y, G);
    if (!m) { o[q] = s[q]; o[q + 1] = s[q + 1]; o[q + 2] = s[q + 2]; o[q + 3] = 255; continue; }
    let sx = m[0], sy = m[1];
    if (sx < -0.5 || sy < -0.5 || sx > w - 0.5 || sy > hh - 0.5) {
      if (edge === 'bg' || m[2]) { o[q] = bg[0]; o[q + 1] = bg[1]; o[q + 2] = bg[2]; o[q + 3] = 255; continue; }
    }
    sx = clamp(sx, 0, w - 1); sy = clamp(sy, 0, hh - 1);
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, hh - 1), fx = sx - x0, fy = sy - y0;
    const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, d = (y1 * w + x1) * 4;
    for (let k = 0; k < 3; k++) o[q + k] = (s[a + k] * (1 - fx) + s[b + k] * fx) * (1 - fy) + (s[c + k] * (1 - fx) + s[d + k] * fx) * fy;
    o[q + 3] = 255;
  }
  return out;
}
const RAD = Math.PI / 180;
const DEFORMS = {
  circle: { n: 'Kreis|Circle', p: [], map: () => (x, y, G) => {
    const nx = (x - G.cx) / G.rx, ny = (y - G.cy) / G.ry, r = Math.hypot(nx, ny); if (r >= 1) return null; if (r === 0) return [x, y];
    const sc = Math.asin(r) / (Math.PI / 2) / r; return [G.cx + nx * sc * G.rx, G.cy + ny * sc * G.ry];
  } },
  cylH: { n: 'Zylinder – horizontal|Cylinder – Horizontal', p: [{ k: 'amount', l: 'Stärke (%)|Strength (%)', min: 0, max: 100, def: 100 }], map: p => (x, y, G) => {
    const nx = (x - G.cx) / G.rx; if (Math.abs(nx) >= 1) return null; const t = Math.asin(nx) / (Math.PI / 2); return [G.cx + (nx + (t - nx) * p.amount / 100) * G.rx, y];
  } },
  cylV: { n: 'Zylinder – vertikal|Cylinder – Vertical', p: [{ k: 'amount', l: 'Stärke (%)|Strength (%)', min: 0, max: 100, def: 100 }], map: p => (x, y, G) => {
    const ny = (y - G.cy) / G.ry; if (Math.abs(ny) >= 1) return null; const t = Math.asin(ny) / (Math.PI / 2); return [x, G.cy + (ny + (t - ny) * p.amount / 100) * G.ry];
  } },
  pentagon: { n: 'Fünfeck|Pentagon', p: [], map: () => (x, y, G) => {
    const nx = (x - G.cx) / G.rx, ny = (y - G.cy) / G.ry, r = Math.hypot(nx, ny); if (r === 0) return [x, y];
    const sec = Math.PI * 2 / 5; let th = Math.atan2(ny, nx) + Math.PI / 2; th = ((th % sec) + sec) % sec - sec / 2;
    const rp = Math.cos(Math.PI / 5) / Math.cos(th); if (r > rp) return [-9, -9, 1];
    const ux = nx / r, uy = ny / r, s = (r / rp) / Math.max(Math.abs(ux), Math.abs(uy));
    return [G.cx + ux * s * G.rx, G.cy + uy * s * G.ry];
  } },
  perspH: { n: 'Perspektive – horizontal|Perspective – Horizontal', p: [{ k: 'amount', l: 'Verzerrung|Distortion', min: -100, max: 100, def: 40 }], map: p => (x, y, G) => {
    const t = G.h > 1 ? y / (G.h - 1) : 0, a = p.amount / 100, k = a >= 0 ? 1 - a * (1 - t) : 1 + a * t;
    return [G.cx + (x - G.cx) / Math.max(0.01, k), y, 1];
  } },
  perspV: { n: 'Perspektive – vertikal|Perspective – Vertical', p: [{ k: 'amount', l: 'Verzerrung|Distortion', min: -100, max: 100, def: 40 }], map: p => (x, y, G) => {
    const t = G.w > 1 ? x / (G.w - 1) : 0, a = p.amount / 100, k = a >= 0 ? 1 - a * (1 - t) : 1 + a * t;
    return [x, G.cy + (y - G.cy) / Math.max(0.01, k), 1];
  } },
  pinch: { n: 'Kneifen|Pinch', p: [{ k: 'amount', l: 'Stärke|Strength', min: 0, max: 100, def: 50 }], map: p => (x, y, G) => {
    const nx = (x - G.cx) / G.rx, ny = (y - G.cy) / G.ry, r = Math.hypot(nx, ny); if (r >= 1 || r === 0) return null;
    const sc = Math.pow(r, 1 - 0.75 * p.amount / 100) / r; return [G.cx + nx * sc * G.rx, G.cy + ny * sc * G.ry];
  } },
  punch: { n: 'Ausbeulen|Punch', p: [{ k: 'amount', l: 'Stärke|Strength', min: 0, max: 100, def: 50 }], map: p => (x, y, G) => {
    const nx = (x - G.cx) / G.rx, ny = (y - G.cy) / G.ry, r = Math.hypot(nx, ny); if (r >= 1 || r === 0) return null;
    const sc = Math.pow(r, 1 + 1.5 * p.amount / 100) / r; return [G.cx + nx * sc * G.rx, G.cy + ny * sc * G.ry];
  } },
  ripple: { n: 'Kräuseln|Ripple', p: [{ k: 'amp', l: 'Amplitude|Amplitude', min: 1, max: 100, def: 8 }, { k: 'wave', l: 'Wellenlänge|Wavelength', min: 2, max: 200, def: 24 },
    { k: 'cx', l: 'Mitte horizontal (%)|Center horizontal (%)', min: 0, max: 100, def: 50 }, { k: 'cy', l: 'Mitte vertikal (%)|Center vertical (%)', min: 0, max: 100, def: 50 }],
    edge: 'clamp', map: p => (x, y, G) => {
      const cx = G.w * p.cx / 100, cy = G.h * p.cy / 100, d = Math.hypot(x - cx, y - cy); if (d === 0) return null;
      const nd = d + p.amp * Math.sin(2 * Math.PI * d / p.wave); return [cx + (x - cx) * nd / d, cy + (y - cy) * nd / d];
    } },
  rotMirror: { n: 'Rotierender Spiegel|Rotating Mirror', p: [{ k: 'angle', l: 'Winkel|Angle', min: 0, max: 359, def: 0 }], map: p => (x, y, G) => {
    const a = p.angle * RAD, nx = -Math.sin(a), ny = Math.cos(a), d = (x - G.cx) * nx + (y - G.cy) * ny; if (d <= 0) return null;
    return [x - 2 * d * nx, y - 2 * d * ny];
  } },
  skew: { n: 'Neigen|Skew', p: [{ k: 'dir', l: 'Richtung|Direction', t: 'select', o: [['h', 'Horizontal|Horizontal'], ['v', 'Vertikal|Vertical']], def: 'h' },
    { k: 'angle', l: 'Winkel|Angle', min: -45, max: 45, def: 20 }], map: p => (x, y, G) => {
      const t = Math.tan(p.angle * RAD); return p.dir === 'h' ? [x + (y - G.cy) * t, y, 1] : [x, y + (x - G.cx) * t, 1];
    } },
  spiked: { n: 'Strahlenkranz|Spiked Halo', p: [{ k: 'spikes', l: 'Zacken|Spikes', min: 2, max: 64, def: 16 }, { k: 'amount', l: 'Stärke|Intensity', min: 0, max: 100, def: 50 }],
    edge: 'clamp', map: p => (x, y, G) => {
      const nx = (x - G.cx) / G.rx, ny = (y - G.cy) / G.ry, r = Math.hypot(nx, ny), th = Math.atan2(ny, nx);
      const sc = 1 + (p.amount / 100) * 0.35 * Math.sin(p.spikes * th) * r; return [G.cx + (x - G.cx) * sc, G.cy + (y - G.cy) * sc];
    } },
  twirl: { n: 'Wirbel|Twirl', p: [{ k: 'deg', l: 'Grad|Degrees', min: -720, max: 720, def: 180 }], map: p => (x, y, G) => {
    const R = Math.min(G.rx, G.ry), dx = x - G.cx, dy = y - G.cy, r = Math.hypot(dx, dy) / R; if (r >= 1) return null;
    const a = p.deg * RAD * (1 - r) * (1 - r), c = Math.cos(a), s = Math.sin(a); return [G.cx + dx * c - dy * s, G.cy + dx * s + dy * c];
  } },
  wave: { n: 'Welle|Wave', p: [{ k: 'ha', l: 'Horiz. Amplitude|Horiz. amplitude', min: 0, max: 100, def: 10 }, { k: 'hw', l: 'Horiz. Wellenlänge|Horiz. wavelength', min: 2, max: 200, def: 40 },
    { k: 'va', l: 'Vert. Amplitude|Vert. amplitude', min: 0, max: 100, def: 10 }, { k: 'vw', l: 'Vert. Wellenlänge|Vert. wavelength', min: 2, max: 200, def: 40 }],
    edge: 'clamp', map: p => (x, y) => [x + p.ha * Math.sin(2 * Math.PI * y / p.hw), y + p.va * Math.sin(2 * Math.PI * x / p.vw)] },
  wind: { n: 'Wind|Wind', p: [{ k: 'dir', l: 'Richtung|Direction', t: 'select', o: [['l', 'Von links|From left'], ['r', 'Von rechts|From right']], def: 'l' },
    { k: 'amount', l: 'Stärke|Strength', min: 1, max: 100, def: 40 }], fx: (s, p) => windImg(s, p.dir === 'l', p.amount) },
};

// ------------------------------------------------ Farbanpassungen
function brightContrastImg(src, b, c) {
  const cf = c >= 0 ? 1 / Math.max(0.01, 1 - c / 100 * 0.99) : 1 + c / 100;
  return lutImg(src, makeLut(v => (v - 128) * cf + 128 + b * 2.55));
}
function gammaImg(src, gr, gg, gb) {
  const L = g => makeLut(v => 255 * Math.pow(v / 255, 1 / Math.max(0.01, g)));
  return lutImg(src, L(gr), L(gg), L(gb));
}
function hmsImg(src, sh, mid, hi) {
  const gm = Math.pow(2, -mid / 100);
  return lutImg(src, makeLut(v => {
    let t = v / 255; t = Math.pow(t, gm);
    t += 0.3 * (sh / 100) * (1 - t) * (1 - t) * (t > 0 ? 1 : 0.5) + 0.3 * (hi / 100) * t * t;
    return clamp(t, 0, 1) * 255;
  }));
}
function hslAdjustImg(src, dh, ds, dl) {
  return mapPixels(src, (r, g, b) => {
    let [hh, s, l] = rgbToHsl(r, g, b);
    hh += dh / 360; s = ds >= 0 ? s + (1 - s) * ds / 100 : s * (1 + ds / 100); l = dl >= 0 ? l + (1 - l) * dl / 100 : l * (1 + dl / 100);
    return hslToRgb(hh, s, l);
  });
}
function rgbAdjustImg(src, r, g, b) { const L = p => makeLut(v => v + 255 * p / 100); return lutImg(src, L(r), L(g), L(b)); }
function colorizeImg(src, hue, sat) { return mapPixels(src, (r, g, b) => hslToRgb(hue / 255, sat / 255, luma(r, g, b) / 255)); }
function grayImg(src) { return mapPixels(src, (r, g, b) => { const l = luma(r, g, b); return [l, l, l]; }); }
function negativeImg(src) { const l = makeLut(v => 255 - v); return lutImg(src, l); }
function posterizeImg(src, bits) { const n = (1 << bits) - 1; return lutImg(src, makeLut(v => Math.round(v / 255 * n) * 255 / n)); }
function solarizeImg(src, th) { return lutImg(src, makeLut(v => v > th ? 255 - v : v)); }
function equalizeImg(src) {
  const s = src.data, hist = new Float64Array(256), n = s.length / 4;
  for (let i = 0; i < s.length; i += 4) hist[Math.round(luma(s[i], s[i + 1], s[i + 2]))]++;
  const cdf = new Float64Array(256); let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; cdf[i] = acc; }
  let mn = 0; while (mn < 255 && !hist[mn]) mn++;
  const map = i => (cdf[i] - cdf[mn]) / Math.max(1, n - cdf[mn]) * 255;
  return mapPixels(src, (r, g, b) => { const l = Math.round(luma(r, g, b)), d = map(l) - l; return [r + d, g + d, b + d]; });
}
function stretchImg(src) {
  const s = src.data, hist = new Float64Array(256), n = s.length / 4;
  for (let i = 0; i < s.length; i += 4) hist[Math.round(luma(s[i], s[i + 1], s[i + 2]))]++;
  let lo = 0, hi = 255, acc = 0; const cut = n * 0.005;
  for (; lo < 255; lo++) { acc += hist[lo]; if (acc > cut) break; }
  acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > cut) break; }
  if (hi <= lo) return mapPixels(src, (r, g, b) => [r, g, b]);
  return lutImg(src, makeLut(v => (v - lo) * 255 / (hi - lo)));
}
function seamlessImg(src) {
  const { width: w, height: hh, data: s } = src, out = new ImageData(w, hh), o = out.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const x2 = (x + (w >> 1)) % w, y2 = (y + (hh >> 1)) % hh;
    const wx = 1 - Math.abs((x + 0.5) / w * 2 - 1), wy = 1 - Math.abs((y + 0.5) / hh * 2 - 1);
    const q = (y * w + x) * 4, qa = (y * w + x2) * 4, qb = (y2 * w + x) * 4, qc = (y2 * w + x2) * 4;
    for (let c = 0; c < 3; c++) {
      const top = s[q + c] * wx + s[qa + c] * (1 - wx), bot = s[qb + c] * wx + s[qc + c] * (1 - wx);
      o[q + c] = top * wy + bot * (1 - wy);
    }
    o[q + 3] = 255;
  }
  return out;
}

// ------------------------------------------------ Filterverzeichnis (für Menüs und Filterbrowser)
const K_BLUR = [1, 2, 1, 2, 4, 2, 1, 2, 1], K_BLUR5 = [1, 4, 6, 4, 1, 4, 16, 24, 16, 4, 6, 24, 36, 24, 6, 4, 16, 24, 16, 4, 1, 4, 6, 4, 1];
const FILTERS = {
  blur: { n: 'Weichzeichnen|Blur', g: 'blur', pad: 1, f: s => convolve(s, K_BLUR, 3, 16) },
  blurmore: { n: 'Stärker weichzeichnen|Blur More', g: 'blur', pad: 2, f: s => convolve(s, K_BLUR5, 5, 256) },
  gauss: { n: 'Gaußscher Weichzeichner|Gaussian Blur', g: 'blur', p: [{ k: 'radius', l: 'Radius|Radius', min: 0.5, max: 50, step: 0.5, def: 2 }], pad: p => Math.ceil(p.radius * 1.5) + 2, f: (s, p) => gaussImg(s, p.radius) },
  motion: { n: 'Bewegungsunschärfe|Motion Blur', g: 'blur', p: [{ k: 'angle', l: 'Winkel|Angle', min: 0, max: 359, def: 0 }, { k: 'len', l: 'Stärke|Intensity', min: 1, max: 100, def: 10 }], pad: p => p.len, f: (s, p) => motionBlurImg(s, p.angle, p.len) },
  edgeenh: { n: 'Kanten betonen|Edge Enhance', g: 'edge', pad: 1, f: s => convolve(s, [-1, -1, -1, -1, 18, -1, -1, -1, -1], 3, 10) },
  edgemore: { n: 'Kanten stärker betonen|Edge Enhance More', g: 'edge', pad: 1, f: s => convolve(s, [-1, -1, -1, -1, 12, -1, -1, -1, -1], 3, 4) },
  findedges: { n: 'Kanten finden|Find Edges', g: 'edge', pad: 1, f: s => convolve(s, [-1, -1, -1, -1, 8, -1, -1, -1, -1], 3, 1, 0, { abs: true }) },
  findh: { n: 'Horizontale Kanten finden|Find Horizontal Edges', g: 'edge', pad: 1, f: s => convolve(s, [-1, -2, -1, 0, 0, 0, 1, 2, 1], 3, 1, 0, { abs: true }) },
  findv: { n: 'Vertikale Kanten finden|Find Vertical Edges', g: 'edge', pad: 1, f: s => convolve(s, [-1, 0, 1, -2, 0, 2, -1, 0, 1], 3, 1, 0, { abs: true }) },
  trace: { n: 'Konturen nachzeichnen|Trace Contour', g: 'edge', pad: 1, f: s => convolve(s, [-1, -1, -1, -1, 8, -1, -1, -1, -1], 3, 0.5, 0, { abs: true, invert: true }) },
  addnoise: { n: 'Rauschen hinzufügen|Add Noise', g: 'noise', p: [{ k: 'amount', l: 'Rauschen (%)|Noise (%)', min: 0, max: 100, def: 20 }, { k: 'uniform', l: 'Gleichmäßig (einfarbig)|Uniform (monochrome)', t: 'check', def: false }], f: (s, p) => noiseImg(s, p.amount, p.uniform) },
  despeckle: { n: 'Entflecken|Despeckle', g: 'noise', pad: 1, f: s => medianImg(s, 3, 24) },
  median: { n: 'Medianfilter|Median Filter', g: 'noise', p: [{ k: 'size', l: 'Filterapertur|Filter aperture', t: 'select', o: [[3, '3x3'], [5, '5x5'], [7, '7x7'], [9, '9x9'], [11, '11x11']], def: 3 }], pad: p => p.size, f: (s, p) => medianImg(s, +p.size) },
  sharpen: { n: 'Schärfen|Sharpen', g: 'sharpen', pad: 1, f: s => convolve(s, [-1, -1, -1, -1, 16, -1, -1, -1, -1], 3, 8) },
  sharpmore: { n: 'Stärker schärfen|Sharpen More', g: 'sharpen', pad: 1, f: s => convolve(s, [-1, -1, -1, -1, 12, -1, -1, -1, -1], 3, 4) },
  unsharp: { n: 'Unscharf maskieren|Unsharp Mask', g: 'sharpen', p: [{ k: 'radius', l: 'Radius|Radius', min: 0.5, max: 20, step: 0.5, def: 2 }, { k: 'strength', l: 'Stärke (%)|Strength (%)', min: 1, max: 500, def: 100 }, { k: 'clip', l: 'Schwellenwert|Clipping', min: 0, max: 100, def: 5 }],
    pad: p => Math.ceil(p.radius * 1.5) + 2, f: (s, p) => unsharpImg(s, p.radius, p.strength, p.clip) },
  dilate: { n: 'Dilatieren|Dilate', g: 'other', pad: 1, f: s => morphImg(s, true) },
  emboss: { n: 'Prägen|Emboss', g: 'other', pad: 1, f: s => embossImg(s) },
  erode: { n: 'Erodieren|Erode', g: 'other', pad: 1, f: s => morphImg(s, false) },
  hotwax: { n: 'Heißwachs-Beschichtung|Hot Wax Coating', g: 'other', pad: 1, f: s => embossImg(s, app.fg) },
  mosaic: { n: 'Mosaik|Mosaic', g: 'other', p: [{ k: 'bw', l: 'Blockbreite|Block width', min: 2, max: 200, def: 8 }, { k: 'bh', l: 'Blockhöhe|Block height', min: 2, max: 200, def: 8 }], f: (s, p) => mosaicImg(s, p.bw, p.bh) },
  soften: { n: 'Weicher|Soften', g: 'other', pad: 1, f: s => convolve(s, [1, 1, 1, 1, 8, 1, 1, 1, 1], 3, 16) },
  softenmore: { n: 'Stärker weicher|Soften More', g: 'other', pad: 1, f: s => convolve(s, [1, 1, 1, 1, 4, 1, 1, 1, 1], 3, 12) },
};
