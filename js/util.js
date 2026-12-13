'use strict';
// ---------------------------------------------------------------- Allgemeine Helfer
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const escapeHTML = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Farbe aus den CSS-Variablen (z. B. '--face'), damit Canvas-Flächen zum Rest passen
function cssVar(name, fallback) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; }

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else Object.assign(el.style, v); }
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (typeof v === 'boolean') { el[k] = v; }
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; el.append(k instanceof Node ? k : String(k)); }
  return el;
}
function newCanvas(w, hh) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, hh | 0); return c; }
function canvasFromImageData(img) { const c = newCanvas(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0); return c; }

const bus = {
  ev: {},
  on(n, f) { (this.ev[n] || (this.ev[n] = [])).push(f); },
  emit(n, ...a) { for (const f of this.ev[n] || []) { try { f(...a); } catch (e) { console.error(e); } } }
};

// ---------------------------------------------------------------- Farben
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) hh = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) hh = (b - r) / d + 2; else hh = (r - g) / d + 4;
    hh /= 6;
  }
  return [hh, s, l];
}
function hslToRgb(hh, s, l) {
  if (s <= 0) { const v = Math.round(l * 255); return [v, v, v]; }
  hh = ((hh % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  return [Math.round(f(hh + 1 / 3) * 255), Math.round(f(hh) * 255), Math.round(f(hh - 1 / 3) * 255)];
}
const toHex = c => '#' + c.slice(0, 3).map(v => (v | 0).toString(16).padStart(2, '0')).join('');
function fromHex(s) {
  s = String(s).trim().replace('#', '');
  if (s.length === 3) s = s.split('').map(c => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  const n = parseInt(s, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
const luma = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;
const cssColor = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const grayOf = c => { const l = Math.round(luma(c[0], c[1], c[2])); return [l, l, l]; };
const packRGBA = c => ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
function fillRGBA(data, c) { new Uint32Array(data.buffer, data.byteOffset, data.length >> 2).fill(packRGBA(c)); }

// ---------------------------------------------------------------- Pixelpuffer
function cloneImageData(d) { return new ImageData(new Uint8ClampedArray(d.data), d.width, d.height); }
function cropBuf(buf, W, x, y, w, hh) {
  const out = new Uint8ClampedArray(w * hh * 4);
  for (let r = 0; r < hh; r++) { const s = ((y + r) * W + x) * 4; out.set(buf.subarray(s, s + w * 4), r * w * 4); }
  return out;
}
function pasteBuf(buf, W, x, y, w, hh, src) {
  for (let r = 0; r < hh; r++) buf.set(src.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * W + x) * 4);
}
function cropImageData(img, x, y, w, hh) { return new ImageData(cropBuf(img.data, img.width, x, y, w, hh), w, hh); }
function diffBounds(a, b, W, H) {
  const A = new Uint32Array(a.buffer, a.byteOffset, W * H), B = new Uint32Array(b.buffer, b.byteOffset, W * H);
  let minx = W, miny = -1, maxx = -1, maxy = -1;
  for (let y = 0; y < H; y++) {
    const o = y * W; let l = -1;
    for (let x = 0; x < W; x++) if (A[o + x] !== B[o + x]) { l = x; break; }
    if (l < 0) continue;
    let r = l;
    for (let x = W - 1; x > l; x--) if (A[o + x] !== B[o + x]) { r = x; break; }
    if (l < minx) minx = l; if (r > maxx) maxx = r; if (miny < 0) miny = y; maxy = y;
  }
  return maxx < 0 ? null : { x: minx, y: miny, w: maxx - minx + 1, h: maxy - miny + 1 };
}
function fmtBytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
function countColors(data) {
  const bits = new Uint8Array(1 << 21); let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const k = data[i] << 16 | data[i + 1] << 8 | data[i + 2], b = 1 << (k & 7), j = k >> 3;
    if (!(bits[j] & b)) { bits[j] |= b; n++; }
  }
  return n;
}

// ---------------------------------------------------------------- Dateien
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}
async function blobToImageData(blob, name = '', keepAlpha = false) {
  const ext = (String(name).split('.').pop() || '').toLowerCase();
  if (ext === 'tga') return decodeTGA(new Uint8Array(await blob.arrayBuffer()));
  if (ext === 'pcx') return decodePCX(new Uint8Array(await blob.arrayBuffer()));
  if (ext === 'tif' || ext === 'tiff') { const img = await decodeTIFF(new Uint8Array(await blob.arrayBuffer())); return keepAlpha ? img : importAlpha(img).img; }
  let src;
  try { src = await createImageBitmap(blob); }
  catch (e) {
    src = await new Promise((res, rej) => {
      const im = new Image(), u = URL.createObjectURL(blob);
      im.onload = () => res(im); im.onerror = () => rej(new Error(T('Dateiformat nicht lesbar|Cannot decode file'))); im.src = u;
    });
  }
  const w = src.width || src.naturalWidth, hh = src.height || src.naturalHeight;
  const c = newCanvas(w, hh), g = c.getContext('2d', { willReadFrequently: true });
  if (!keepAlpha) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); }
  g.drawImage(src, 0, 0);
  return g.getImageData(0, 0, w, hh);
}
function imageDataToBlob(img, type, q) {
  const c = canvasFromImageData(img);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('encode')), type, q));
}

class ByteWriter {
  constructor(n) { this.b = new Uint8Array(Math.max(1024, n | 0)); this.n = 0; }
  grow(k) { if (this.n + k <= this.b.length) return; let l = this.b.length * 2; while (l < this.n + k) l *= 2; const nb = new Uint8Array(l); nb.set(this.b.subarray(0, this.n)); this.b = nb; }
  byte(v) { if (this.n >= this.b.length) this.grow(1); this.b[this.n++] = v; }
  bytes(a) { this.grow(a.length); this.b.set(a, this.n); this.n += a.length; }
  word(v) { this.byte(v & 255); this.byte(v >> 8 & 255); }
  str(s) { for (const c of s) this.byte(c.charCodeAt(0)); }
  result() { return this.b.subarray(0, this.n); }
}

function encodeBMP(img) {
  const { width: w, height: hh, data } = img, row = (w * 3 + 3) & ~3, size = 54 + row * hh;
  const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8[0] = 0x42; u8[1] = 0x4D; dv.setUint32(2, size, true); dv.setUint32(10, 54, true); dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true); dv.setInt32(22, hh, true); dv.setUint16(26, 1, true); dv.setUint16(28, 24, true);
  dv.setUint32(34, row * hh, true); dv.setInt32(38, 2835, true); dv.setInt32(42, 2835, true);
  for (let y = 0; y < hh; y++) {
    let o = 54 + (hh - 1 - y) * row;
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; u8[o++] = data[i + 2]; u8[o++] = data[i + 1]; u8[o++] = data[i]; }
  }
  return new Blob([buf], { type: 'image/bmp' });
}
function encodeTGA(img) {
  const { width: w, height: hh, data } = img, out = new Uint8Array(18 + w * hh * 3);
  out[2] = 2; out[12] = w & 255; out[13] = w >> 8; out[14] = hh & 255; out[15] = hh >> 8; out[16] = 24; out[17] = 0x20;
  let o = 18; for (let i = 0; i < data.length; i += 4) { out[o++] = data[i + 2]; out[o++] = data[i + 1]; out[o++] = data[i]; }
  return new Blob([out], { type: 'image/x-tga' });
}
function encodePCX(img) {
  const { width: w, height: hh, data } = img, bpl = w + (w & 1), hdr = new Uint8Array(128);
  hdr[0] = 10; hdr[1] = 5; hdr[2] = 1; hdr[3] = 8; hdr[8] = (w - 1) & 255; hdr[9] = (w - 1) >> 8; hdr[10] = (hh - 1) & 255; hdr[11] = (hh - 1) >> 8;
  hdr[12] = 72; hdr[14] = 72; hdr[65] = 3; hdr[66] = bpl & 255; hdr[67] = bpl >> 8; hdr[68] = 1;
  const bw = new ByteWriter(w * hh * 3 + 1024), line = new Uint8Array(bpl);
  for (let y = 0; y < hh; y++) for (let pl = 0; pl < 3; pl++) {
    for (let x = 0; x < bpl; x++) line[x] = x < w ? data[(y * w + x) * 4 + pl] : 0;
    let x = 0;
    while (x < bpl) {
      const v = line[x]; let n = 1;
      while (x + n < bpl && line[x + n] === v && n < 63) n++;
      if (n > 1 || (v & 0xC0) === 0xC0) { bw.byte(0xC0 | n); bw.byte(v); } else bw.byte(v);
      x += n;
    }
  }
  return new Blob([hdr, bw.result()], { type: 'image/x-pcx' });
}
function decodeTGA(b) {
  const idl = b[0], cmt = b[1], type = b[2], cmFirst = b[3] | b[4] << 8, cmLen = b[5] | b[6] << 8, cmBits = b[7];
  const w = b[12] | b[13] << 8, hh = b[14] | b[15] << 8, bpp = b[16], desc = b[17];
  let p = 18 + idl, cmap = null;
  if (cmt === 1) {
    const cb = Math.ceil(cmBits / 8); cmap = [];
    for (let i = 0; i < cmLen; i++) {
      const o = p + i * cb;
      if (cb >= 3) cmap.push([b[o + 2], b[o + 1], b[o]]);
      else { const v = b[o] | b[o + 1] << 8; cmap.push([(v >> 10 & 31) * 255 / 31 | 0, (v >> 5 & 31) * 255 / 31 | 0, (v & 31) * 255 / 31 | 0]); }
    }
    p += cmLen * cb;
  }
  const bp = Math.ceil(bpp / 8), n = w * hh, px = new Uint8Array(n * bp);
  if (type < 9) px.set(b.subarray(p, p + n * bp));
  else {
    let i = 0;
    while (i < n * bp && p < b.length) {
      const c = b[p++], cnt = (c & 127) + 1;
      if (c & 128) { const v = b.subarray(p, p + bp); p += bp; for (let k = 0; k < cnt && i < n * bp; k++) { px.set(v, i); i += bp; } }
      else { px.set(b.subarray(p, p + cnt * bp).subarray(0, Math.max(0, n * bp - i)), i); p += cnt * bp; i += cnt * bp; }
    }
  }
  const out = new ImageData(w, hh), d = out.data, top = desc & 32, t = type & ~8;
  for (let y = 0; y < hh; y++) {
    const sy = top ? y : hh - 1 - y;
    for (let x = 0; x < w; x++) {
      const s = (sy * w + x) * bp, o = (y * w + x) * 4; let r, g, bl;
      if (t === 1) { const c = cmap[px[s] - cmFirst] || [0, 0, 0]; [r, g, bl] = c; }
      else if (t === 3) { r = g = bl = px[s]; }
      else if (bp === 2) { const v = px[s] | px[s + 1] << 8; r = (v >> 10 & 31) * 255 / 31; g = (v >> 5 & 31) * 255 / 31; bl = (v & 31) * 255 / 31; }
      else { bl = px[s]; g = px[s + 1]; r = px[s + 2]; }
      d[o] = r; d[o + 1] = g; d[o + 2] = bl; d[o + 3] = 255;
    }
  }
  return out;
}
function decodePCX(b) {
  const bpp = b[3], xmin = b[4] | b[5] << 8, ymin = b[6] | b[7] << 8, xmax = b[8] | b[9] << 8, ymax = b[10] | b[11] << 8, np = b[65], bpl = b[66] | b[67] << 8;
  const w = xmax - xmin + 1, hh = ymax - ymin + 1, total = bpl * np * hh, raw = new Uint8Array(total);
  let p = 128, i = 0;
  while (i < total && p < b.length) {
    const c = b[p++];
    if ((c & 0xC0) === 0xC0) { const cnt = c & 63, v = b[p++]; for (let k = 0; k < cnt && i < total; k++) raw[i++] = v; }
    else raw[i++] = c;
  }
  const out = new ImageData(w, hh), d = out.data; let pal = null;
  if (bpp === 8 && np === 1) { const o = b.length - 768; pal = []; for (let k = 0; k < 256; k++) pal.push([b[o + k * 3], b[o + k * 3 + 1], b[o + k * 3 + 2]]); }
  const ega = []; for (let k = 0; k < 16; k++) ega.push([b[16 + k * 3], b[17 + k * 3], b[18 + k * 3]]);
  for (let y = 0; y < hh; y++) {
    const row = y * bpl * np;
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, bl = 0;
      if (bpp === 8 && np === 1) [r, g, bl] = pal[raw[row + x]];
      else if (bpp === 8 && np >= 3) { r = raw[row + x]; g = raw[row + bpl + x]; bl = raw[row + 2 * bpl + x]; }
      else if (bpp === 1) {
        let idx = 0;
        for (let pl = 0; pl < np; pl++) idx |= ((raw[row + pl * bpl + (x >> 3)] >> (7 - (x & 7))) & 1) << pl;
        if (np === 1) r = g = bl = idx ? 255 : 0; else [r, g, bl] = ega[idx];
      }
      const o = (y * w + x) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = bl; d[o + 3] = 255;
    }
  }
  return out;
}

// ---------------------------------------------------------------- GIF + Farbreduktion
function lzwEncode(idx, minCode, bw) {
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, next = eoi + 1, gen = 1;
  const tab = new Int32Array(4096 * 256), stamp = new Int32Array(4096 * 256);
  let cur = 0, nb = 0; const sub = new Uint8Array(255); let sn = 0;
  const put = v => { sub[sn++] = v; if (sn === 255) { bw.byte(255); bw.bytes(sub); sn = 0; } };
  const emit = c => { cur |= c << nb; nb += size; while (nb >= 8) { put(cur & 255); cur >>>= 8; nb -= 8; } };
  bw.byte(minCode); emit(clear);
  let pre = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i], key = pre << 8 | k;
    if (stamp[key] === gen) { pre = tab[key]; continue; }
    emit(pre);
    if (next === 4096) { emit(clear); gen++; size = minCode + 1; next = eoi + 1; }
    else { if (next >= (1 << size)) size++; tab[key] = next++; stamp[key] = gen; }
    pre = k;
  }
  emit(pre); emit(eoi); if (nb > 0) put(cur & 255);
  if (sn > 0) { bw.byte(sn); bw.bytes(sub.subarray(0, sn)); }
  bw.byte(0);
}
function encodeGIF(w, hh, idx, pal, trans = -1) {
  let bits = 1; while ((1 << bits) < pal.length) bits++;
  const n = 1 << bits, bw = new ByteWriter(w * hh / 2 + 2048);
  bw.str('GIF89a'); bw.word(w); bw.word(hh); bw.byte(0x80 | ((bits - 1) << 4) | (bits - 1)); bw.byte(0); bw.byte(0);
  for (let i = 0; i < n; i++) { const c = pal[i] || [0, 0, 0]; bw.byte(c[0]); bw.byte(c[1]); bw.byte(c[2]); }
  if (trans >= 0) { bw.byte(0x21); bw.byte(0xF9); bw.byte(4); bw.byte(1); bw.word(0); bw.byte(trans); bw.byte(0); }
  bw.byte(0x2C); bw.word(0); bw.word(0); bw.word(w); bw.word(hh); bw.byte(0);
  lzwEncode(idx, Math.max(2, bits), bw);
  bw.byte(0x3B);
  return new Blob([bw.result()], { type: 'image/gif' });
}
const PAL_WIN16 = [[0, 0, 0], [128, 0, 0], [0, 128, 0], [128, 128, 0], [0, 0, 128], [128, 0, 128], [0, 128, 128], [192, 192, 192],
  [128, 128, 128], [255, 0, 0], [0, 255, 0], [255, 255, 0], [0, 0, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255]];
const PAL_STANDARD = (() => {
  const p = []; for (let r = 0; r < 6; r++) for (let g = 0; g < 6; g++) for (let b = 0; b < 6; b++) p.push([r * 51, g * 51, b * 51]);
  for (let i = 0; i < 40; i++) { const v = Math.round(i * 255 / 39); p.push([v, v, v]); }
  return p;
})();
const PAL_GRAY = Array.from({ length: 256 }, (_, i) => [i, i, i]);
function medianCut(data, n) {
  const exact = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const k = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
    if (!exact.has(k)) { exact.set(k, 1); if (exact.size > n) break; }
  }
  if (exact.size <= n) return [...exact.keys()].map(k => [k >> 16 & 255, k >> 8 & 255, k & 255]);
  const cnt = new Float64Array(32768), sr = new Float64Array(32768), sg = new Float64Array(32768), sb = new Float64Array(32768);
  for (let i = 0; i < data.length; i += 4) {
    const k = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | (data[i + 2] >> 3);
    cnt[k]++; sr[k] += data[i]; sg[k] += data[i + 1]; sb[k] += data[i + 2];
  }
  const comp = (k, c) => c === 0 ? k >> 10 : c === 1 ? (k >> 5) & 31 : k & 31;
  const mk = bins => {
    const mn = [31, 31, 31], mx = [0, 0, 0]; let count = 0;
    for (const k of bins) { count += cnt[k]; for (let c = 0; c < 3; c++) { const v = comp(k, c); if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; } }
    const rg = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], ch = rg[1] >= rg[0] && rg[1] >= rg[2] ? 1 : rg[0] >= rg[2] ? 0 : 2;
    return { bins, count, ch, range: rg[ch] };
  };
  const all = []; for (let k = 0; k < 32768; k++) if (cnt[k]) all.push(k);
  const boxes = [mk(all)];
  while (boxes.length < n) {
    let bi = -1, bs = -1;
    for (let i = 0; i < boxes.length; i++) { const b = boxes[i]; if (b.bins.length < 2) continue; const s = (b.range + 1) * Math.sqrt(b.count); if (s > bs) { bs = s; bi = i; } }
    if (bi < 0) break;
    const b = boxes[bi]; b.bins.sort((x, y) => comp(x, b.ch) - comp(y, b.ch));
    let acc = 0, cut = 1; const half = b.count / 2;
    for (let i = 0; i < b.bins.length - 1; i++) { acc += cnt[b.bins[i]]; if (acc >= half) { cut = i + 1; break; } cut = i + 1; }
    boxes.splice(bi, 1, mk(b.bins.slice(0, cut)), mk(b.bins.slice(cut)));
  }
  return boxes.map(b => { let c = 0, r = 0, g = 0, bl = 0; for (const k of b.bins) { c += cnt[k]; r += sr[k]; g += sg[k]; bl += sb[k]; } return [Math.round(r / c), Math.round(g / c), Math.round(bl / c)]; });
}
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// key/keyIdx: Pixel in der transparenten Farbe behalten ihren Eintrag; andere Pixel bekommen ihn nie
function mapToPalette(img, pal, dither = 'none', key = -1, keyIdx = -1) {
  const { width: w, height: hh, data } = img, out = new ImageData(w, hh), o = out.data, idx = new Uint8Array(w * hh);
  const exact = new Map(); pal.forEach((c, i) => { const k = c[0] << 16 | c[1] << 8 | c[2]; if (!exact.has(k)) exact.set(k, i); });
  const cache = new Int16Array(262144).fill(-1);
  const near = (r, g, b) => {
    const ek = exact.get(r << 16 | g << 8 | b); if (ek !== undefined && ek !== keyIdx) return ek;
    const k = (r >> 2) << 12 | (g >> 2) << 6 | (b >> 2); let c = cache[k]; if (c >= 0) return c;
    let bd = 1e12; c = 0;
    for (let j = 0; j < pal.length; j++) { if (j === keyIdx) continue; const p = pal[j], dr = r - p[0], dg = g - p[1], db = b - p[2], d = dr * dr * 3 + dg * dg * 4 + db * db * 2; if (d < bd) { bd = d; c = j; } }
    cache[k] = c; return c;
  };
  if (dither === 'fs') {
    let cur = new Float32Array(w * 3 + 6), nxt = new Float32Array(w * 3 + 6);
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, e = 3 + x * 3;
        if (key >= 0 && (data[i] << 16 | data[i + 1] << 8 | data[i + 2]) === key) { idx[y * w + x] = keyIdx; o[i] = data[i]; o[i + 1] = data[i + 1]; o[i + 2] = data[i + 2]; o[i + 3] = 255; continue; }
        const r = clamp(Math.round(data[i] + cur[e]), 0, 255), g = clamp(Math.round(data[i + 1] + cur[e + 1]), 0, 255), b = clamp(Math.round(data[i + 2] + cur[e + 2]), 0, 255);
        const c = near(r, g, b), p = pal[c]; idx[y * w + x] = c;
        o[i] = p[0]; o[i + 1] = p[1]; o[i + 2] = p[2]; o[i + 3] = 255;
        const er = r - p[0], eg = g - p[1], eb = b - p[2];
        cur[e + 3] += er * 7 / 16; cur[e + 4] += eg * 7 / 16; cur[e + 5] += eb * 7 / 16;
        nxt[e - 3] += er * 3 / 16; nxt[e - 2] += eg * 3 / 16; nxt[e - 1] += eb * 3 / 16;
        nxt[e] += er * 5 / 16; nxt[e + 1] += eg * 5 / 16; nxt[e + 2] += eb * 5 / 16;
        nxt[e + 3] += er / 16; nxt[e + 4] += eg / 16; nxt[e + 5] += eb / 16;
      }
      const t = cur; cur = nxt; nxt = t; nxt.fill(0);
    }
  } else {
    const spread = dither === 'ordered' ? 255 / Math.cbrt(pal.length) : 0;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (key >= 0 && (data[i] << 16 | data[i + 1] << 8 | data[i + 2]) === key) { idx[y * w + x] = keyIdx; o[i] = data[i]; o[i + 1] = data[i + 1]; o[i + 2] = data[i + 2]; o[i + 3] = 255; continue; }
      const off = spread ? (BAYER4[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * spread : 0;
      const c = near(clamp(Math.round(data[i] + off), 0, 255), clamp(Math.round(data[i + 1] + off), 0, 255), clamp(Math.round(data[i + 2] + off), 0, 255));
      const p = pal[c]; idx[y * w + x] = c; o[i] = p[0]; o[i + 1] = p[1]; o[i + 2] = p[2]; o[i + 3] = 255;
    }
  }
  return { out, idx };
}
