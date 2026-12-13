'use strict';
// ---------------------------------------------------------------- Transparenz (eine transparente Farbe je Bild wie in PSP 4), PNG- und TIFF-Codec

// ------------------------------------------------ Transparente Farbe
// Das Bild selbst bleibt deckend (RGB). Alle Pixel in der transparenten Farbe („trans“) gelten als durchsichtig.
const keyOf = c => c ? (c[0] << 16 | c[1] << 8 | c[2]) : -1;
const sameColor = (a, b) => keyOf(a) === keyOf(b);
const KEY_CANDIDATES = [[255, 0, 255], [0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 0, 0], [0, 0, 255]];
// Eine im Bild nicht benutzte Farbe suchen (used: Bitfeld über alle 16,7 Mio. Farben)
function freeColor(used) {
  const has = c => used[c >> 3] & (1 << (c & 7));
  for (const c of KEY_CANDIDATES) if (!has(keyOf(c))) return c.slice();
  for (let k = 0; k < 1 << 24; k++) { const c = (0xFE01FE + k * 7919) & 0xFFFFFF; if (!has(c)) return [c >> 16 & 255, c >> 8 & 255, c & 255]; }
  return null;
}
// Bild mit Alphakanal → deckendes Bild mit einer transparenten Farbe:
// unter 50 % Deckkraft wird transparent, halbtransparente Pixel werden auf Weiß verrechnet.
function importAlpha(img) {
  const d = img.data, n = d.length; let low = 0, semi = 0, zero = 0;
  for (let i = 3; i < n; i += 4) { const a = d[i]; if (a === 255) continue; if (a < 128) low++; if (a) semi++; else zero++; }
  if (!low && !semi) return { img, key: null, semi: false };
  if (zero === n / 4) { for (let i = 3; i < n; i += 4) d[i] = 255; return { img, key: null, semi: false }; } // Alphakanal unbenutzt
  const used = new Uint8Array(1 << 21);
  for (let i = 0; i < n; i += 4) {
    const a = d[i + 3]; if (a < 128) continue;
    if (a < 255) { const k = a / 255; d[i] = d[i] * k + 255 * (1 - k); d[i + 1] = d[i + 1] * k + 255 * (1 - k); d[i + 2] = d[i + 2] * k + 255 * (1 - k); }
    const c = d[i] << 16 | d[i + 1] << 8 | d[i + 2]; used[c >> 3] |= 1 << (c & 7);
  }
  const key = low ? freeColor(used) : null;
  for (let i = 0; i < n; i += 4) { if (d[i + 3] < 128 && key) { d[i] = key[0]; d[i + 1] = key[1]; d[i + 2] = key[2]; } d[i + 3] = 255; }
  return { img, key, semi: semi > 0 };
}
// Kopie mit Alpha 0 für alle Pixel in der transparenten Farbe (Anzeige, WebP, Drucken)
function keyToAlpha(img, key) {
  const out = cloneImageData(img), k = keyOf(key); if (k < 0) return out;
  const d = out.data; for (let i = 0; i < d.length; i += 4) if ((d[i] << 16 | d[i + 1] << 8 | d[i + 2]) === k) d[i + 3] = 0;
  return out;
}
function withoutKey(data, k) {
  let n = 0; for (let i = 0; i < data.length; i += 4) if ((data[i] << 16 | data[i + 1] << 8 | data[i + 2]) !== k) n++;
  const out = new Uint8ClampedArray(Math.max(4, n * 4)); let o = 0;
  for (let i = 0; i < data.length; i += 4) if ((data[i] << 16 | data[i + 1] << 8 | data[i + 2]) !== k) { out[o++] = data[i]; out[o++] = data[i + 1]; out[o++] = data[i + 2]; out[o++] = 255; }
  return out;
}
const isPaletted = doc => !!doc.palette && [1, 4, 8, 'gray'].includes(doc.depth);
// Palette + Indizes zum Speichern (GIF/PNG/TIFF). Die transparente Farbe bekommt einen eigenen Eintrag.
// lossless: nur wenn alle Farben exakt passen (sonst null)
function indexedFor(doc, img, max = 256, lossless = false) {
  const tr = doc.trans, k = keyOf(tr), d = img.data, exact = exactPalette(d, max);
  let pal, dither = 'none';
  if (exact) {
    pal = exact;
    if (doc.palette && doc.palette.length <= max) { const ks = new Set(doc.palette.map(keyOf)); if (exact.every(c => ks.has(keyOf(c)))) pal = doc.palette.map(c => c.slice()); }
    if (k >= 0 && !pal.some(c => keyOf(c) === k) && pal.length < max) pal = pal.concat([tr.slice()]);
  } else {
    if (lossless) return null;
    const room = k >= 0 ? max - 1 : max;
    pal = isPaletted(doc) && doc.palette.filter(c => keyOf(c) !== k).length <= room ? doc.palette.filter(c => keyOf(c) !== k).map(c => c.slice())
      : medianCut(k >= 0 ? withoutKey(d, k) : d, room);
    if (k >= 0) pal = pal.concat([tr.slice()]);
    dither = 'fs';
  }
  const ki = k >= 0 ? pal.findIndex(c => keyOf(c) === k) : -1;
  const m = mapToPalette(img, pal, dither, ki >= 0 ? k : -1, ki);
  return { pal, idx: m.idx, trans: ki };
}

// ------------------------------------------------ zlib (über die Komprimierungs-Streams des Browsers)
async function zlibDeflate(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); }
async function zlibInflate(u8) {
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter(), r = ds.readable.getReader();
  w.write(u8).catch(() => {}); w.close().catch(() => {});
  const parts = []; let n = 0;
  try { for (;;) { const { value, done } = await r.read(); if (done) break; parts.push(value); n += value.length; } }
  catch (e) { if (!n) throw e; } // Datenmüll am Ende einiger TIFF-Streifen ignorieren
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// ------------------------------------------------ PNG schreiben (Palette mit tRNS oder RGB mit transparenter Farbe)
const CRC_TABLE = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(u8, start = 0, end = u8.length) { let c = -1; for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
// o: { pal, idx, trans } für ein Palettenbild oder { img, key } für 24 Bit
async function encodePNG(w, hh, o) {
  const chunks = [];
  const chunk = (type, data) => {
    const b = new Uint8Array(12 + data.length), dv = new DataView(b.buffer);
    dv.setUint32(0, data.length); for (let i = 0; i < 4; i++) b[4 + i] = type.charCodeAt(i);
    b.set(data, 8); dv.setUint32(8 + data.length, crc32(b, 4, 8 + data.length)); chunks.push(b);
  };
  const ihdr = new Uint8Array(13), hv = new DataView(ihdr.buffer); hv.setUint32(0, w); hv.setUint32(4, hh);
  let raw;
  if (o.pal) {
    const n = o.pal.length, bits = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8, rb = Math.ceil(w * bits / 8);
    ihdr[8] = bits; ihdr[9] = 3; chunk('IHDR', ihdr);
    const plte = new Uint8Array(n * 3); o.pal.forEach((c, i) => plte.set(c.slice(0, 3), i * 3)); chunk('PLTE', plte);
    if (o.trans >= 0) { const t = new Uint8Array(o.trans + 1).fill(255); t[o.trans] = 0; chunk('tRNS', t); }
    raw = new Uint8Array((rb + 1) * hh);
    for (let y = 0; y < hh; y++) {
      const r0 = y * (rb + 1) + 1, i0 = y * w;
      if (bits === 8) raw.set(o.idx.subarray(i0, i0 + w), r0);
      else for (let x = 0; x < w; x++) raw[r0 + (x * bits >> 3)] |= o.idx[i0 + x] << (8 - bits - (x * bits & 7));
    }
  } else {
    const d = o.img.data, rb = w * 3;
    ihdr[8] = 8; ihdr[9] = 2; chunk('IHDR', ihdr);
    if (o.key) chunk('tRNS', new Uint8Array([0, o.key[0], 0, o.key[1], 0, o.key[2]]));
    raw = new Uint8Array((rb + 1) * hh);
    const line = new Uint8Array(rb), prev = new Uint8Array(rb), cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(rb));
    for (let y = 0; y < hh; y++) {
      for (let x = 0, i = y * w * 4, p = 0; x < w; x++, i += 4) { line[p++] = d[i]; line[p++] = d[i + 1]; line[p++] = d[i + 2]; }
      let best = 0, bestSum = Infinity;
      for (let f = 0; f < 5; f++) {
        const c = cand[f]; let sum = 0;
        for (let i = 0; i < rb; i++) {
          const a = i >= 3 ? line[i - 3] : 0, b = prev[i], cc = i >= 3 ? prev[i - 3] : 0;
          let pr = 0;
          if (f === 1) pr = a; else if (f === 2) pr = b; else if (f === 3) pr = (a + b) >> 1;
          else if (f === 4) { const p = a + b - cc, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - cc); pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : cc; }
          const v = (line[i] - pr) & 255; c[i] = v; sum += v < 128 ? v : 256 - v;
          if (sum >= bestSum) break;
        }
        if (sum < bestSum) { bestSum = sum; best = f; }
      }
      raw[y * (rb + 1)] = best; raw.set(cand[best], y * (rb + 1) + 1); prev.set(line);
    }
  }
  chunk('IDAT', await zlibDeflate(raw)); chunk('IEND', new Uint8Array(0));
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunks], { type: 'image/png' });
}

// ------------------------------------------------ TIFF: LZW (MSB zuerst, „early change“) und PackBits
function tiffLZWDecode(src, outLen) {
  const out = new Uint8Array(outLen), prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096), lens = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) { suffix[i] = i; first[i] = i; lens[i] = 1; }
  if (src[0] === 0 && (src[1] & 1)) throw new Error(T('Alte LZW-Variante (TIFF 4) wird nicht unterstützt|Old-style LZW (TIFF 4) is not supported'));
  const nBits = src.length * 8;
  let bit = 0, width = 9, next = 258, prev = -1, op = 0;
  const put = code => {
    const l = lens[code]; let p = op + l - 1, c = code;
    for (let k = 0; k < l; k++) { if (p < outLen) out[p] = suffix[c]; p--; c = prefix[c]; }
    op += l;
  };
  while (op < outLen && bit + width <= nBits) {
    const by = bit >> 3, v = src[by] << 16 | (src[by + 1] | 0) << 8 | (src[by + 2] | 0);
    const code = (v >>> (24 - (bit & 7) - width)) & ((1 << width) - 1); bit += width;
    if (code === 257) break;
    if (code === 256) { width = 9; next = 258; prev = -1; continue; }
    if (prev < 0) { if (code > 255) break; put(code); prev = code; continue; }
    if (code < next) {
      put(code);
      if (next < 4096) { prefix[next] = prev; suffix[next] = first[code]; first[next] = first[prev]; lens[next] = lens[prev] + 1; next++; }
    } else if (code === next && next < 4096) {
      prefix[next] = prev; suffix[next] = first[prev]; first[next] = first[prev]; lens[next] = lens[prev] + 1; next++; put(code);
    } else break; // beschädigt
    if (next >= (1 << width) - 1 && width < 12) width++;
    prev = code;
  }
  return out;
}
let _tlzw = null;
function tiffLZWEncode(src) {
  if (!_tlzw) _tlzw = { tab: new Uint16Array(1 << 20), stamp: new Uint16Array(1 << 20), gen: 0 };
  const L = _tlzw, tab = L.tab, stamp = L.stamp;
  const newGen = () => { if (++L.gen > 65535) { stamp.fill(0); L.gen = 1; } };
  const out = new Uint8Array(Math.ceil(src.length * 1.55) + 32);
  let op = 0, acc = 0, nb = 0, width = 9, next = 258;
  const emit = c => { acc = (acc << width) | c; nb += width; while (nb >= 8) { nb -= 8; out[op++] = (acc >>> nb) & 255; } acc &= (1 << nb) - 1; };
  newGen(); emit(256);
  if (src.length) {
    let ent = src[0];
    for (let i = 1; i < src.length; i++) {
      const c = src[i], key = ent << 8 | c;
      if (stamp[key] === L.gen) { ent = tab[key]; continue; }
      emit(ent); tab[key] = next; stamp[key] = L.gen; next++;
      if (next === 4094) { emit(256); width = 9; next = 258; newGen(); }
      else if (next > (1 << width) - 1) width++;
      ent = c;
    }
    emit(ent); next++;
    if (next === 4094) { emit(256); width = 9; } else if (next > (1 << width) - 1) width++;
  }
  emit(257);
  if (nb > 0) out[op++] = (acc << (8 - nb)) & 255;
  return out.slice(0, op);
}
function unpackBits(src, len) {
  const out = new Uint8Array(len); let i = 0, o = 0;
  while (o < len && i < src.length) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) { const c = Math.min(n + 1, len - o, src.length - i); out.set(src.subarray(i, i + c), o); i += n + 1; o += c; }
    else if (n !== -128) { const c = Math.min(1 - n, len - o); out.fill(src[i++], o, o + c); o += c; }
  }
  return out;
}

// ------------------------------------------------ TIFF lesen (erste Seite)
const TIFF_COMP_NAMES = { 2: 'CCITT RLE', 3: 'CCITT Fax 3', 4: 'CCITT Fax 4', 6: 'JPEG (alt/old)', 7: 'JPEG', 34712: 'JPEG 2000', 34887: 'LERC', 50000: 'ZSTD', 50001: 'WebP' };
async function decodeTIFF(b) {
  const bad = m => new Error(m || T('Keine gültige TIFF-Datei|Not a valid TIFF file'));
  if (b.length < 8) throw bad();
  const le = b[0] === 0x49 && b[1] === 0x49; if (!le && !(b[0] === 0x4D && b[1] === 0x4D)) throw bad();
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
  const magic = u16(2); if (magic === 43) throw bad(T('BigTIFF wird nicht unterstützt|BigTIFF is not supported')); if (magic !== 42) throw bad();
  const ifd = u32(4); if (ifd + 2 > b.length) throw bad();
  const SZ = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8], tags = {}, n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12; if (e + 12 > b.length) break;
    const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), sz = SZ[type] || 1;
    if (![1, 3, 4, 5, 6, 7, 8, 9].includes(type)) continue;
    const off = cnt * sz <= 4 ? e + 8 : u32(e + 8), vals = [];
    for (let i = 0; i < cnt; i++) {
      const o = off + i * sz; if (o + sz > b.length) break;
      vals.push(type === 3 || type === 8 ? u16(o) : type === 4 || type === 9 ? u32(o) : type === 5 ? u32(o) / (u32(o + 4) || 1) : b[o]);
    }
    tags[tag] = vals;
  }
  const g = (t, def) => tags[t] && tags[t].length ? tags[t][0] : def;
  const w = g(256, 0), hh = g(257, 0), spp = g(277, 1), bps = (tags[258] || [1])[0], comp = g(259, 1), planar = g(284, 1), pred = g(317, 1), fill = g(266, 1);
  const photo = g(262, spp >= 3 ? 2 : 1), extra = tags[338] || [];
  if (!w || !hh) throw bad();
  if (w * hh > 268435456) throw bad(T('Das Bild ist zu groß.|The image is too large.'));
  if (![1, 5, 8, 32946, 32773].includes(comp)) throw bad(T('TIFF-Komprimierung „|TIFF compression “') + (TIFF_COMP_NAMES[comp] || comp) + T('“ wird nicht unterstützt.|” is not supported.'));
  if (![1, 2, 4, 8, 16].includes(bps) || g(339, 1) === 3) throw bad(T(`TIFF mit ${bps} Bit pro Kanal wird nicht unterstützt.|TIFF with ${bps} bits per channel is not supported.`));
  const base = photo === 2 ? 3 : photo === 5 ? 4 : 1;
  if (![0, 1, 2, 3, 5].includes(photo) || spp < base || (photo === 3 && bps > 8))
    throw bad(T('Dieses TIFF-Farbmodell wird nicht unterstützt (z. B. YCbCr, Lab).|This TIFF color model is not supported (e.g. YCbCr, Lab).'));
  if (pred === 3) throw bad(T('TIFF mit Gleitkomma-Prädiktor wird nicht unterstützt.|TIFF with floating point predictor is not supported.'));
  const planes = planar === 2 ? spp : 1, ppx = planar === 2 ? 1 : spp, bppx = bps * ppx, rowBytes = Math.ceil(w * bppx / 8);
  const buf = Array.from({ length: planes }, () => new Uint8Array(rowBytes * hh));
  const REV = fill === 2 ? Uint8Array.from({ length: 256 }, (_, v) => { let r = 0; for (let k = 0; k < 8; k++) r |= ((v >> k) & 1) << (7 - k); return r; }) : null;
  const decomp = async (o, c, len) => {
    const src = b.subarray(o, Math.min(b.length, o + c));
    if (REV) { const s2 = new Uint8Array(src.length); for (let i = 0; i < src.length; i++) s2[i] = REV[src[i]]; return decode(s2, len); }
    return decode(src, len);
  };
  const decode = async (src, len) => comp === 5 ? tiffLZWDecode(src, len) : comp === 32773 ? unpackBits(src, len) : comp === 1 ? src : await zlibInflate(src);
  const fixRow = (a, off, len) => {
    if (pred !== 2) return;
    if (bps === 8) for (let i = ppx; i < len; i++) a[off + i] = a[off + i] + a[off + i - ppx];
    else if (bps === 16) {
      const rv = new DataView(a.buffer, a.byteOffset + off, len);
      for (let i = ppx; i < len >> 1; i++) rv.setUint16(i * 2, rv.getUint16(i * 2, le) + rv.getUint16((i - ppx) * 2, le), le);
    }
  };
  if (!tags[322]) {
    const rps = Math.min(g(278, hh) || hh, hh), offs = tags[273] || [], cnts = tags[279], per = Math.ceil(hh / rps);
    for (let p = 0; p < planes; p++) for (let s = 0; s < per; s++) {
      const k = p * per + s; if (k >= offs.length) break;
      const rows = Math.min(rps, hh - s * rps), len = rows * rowBytes, start = s * rps * rowBytes;
      const data = await decomp(offs[k], cnts ? cnts[k] : len, len);
      buf[p].set(data.subarray(0, Math.min(len, data.length)), start);
      for (let r = 0; r < rows; r++) fixRow(buf[p], start + r * rowBytes, rowBytes);
    }
  } else {
    const tw = g(322), tl = g(323, tw), offs = tags[324] || tags[273] || [], cnts = tags[325] || tags[279];
    if (bppx % 8) throw bad(T('Gekachelte TIFF-Dateien mit weniger als 8 Bit pro Pixel werden nicht unterstützt.|Tiled TIFF files with less than 8 bits per pixel are not supported.'));
    const Bp = bppx / 8, tRow = tw * Bp, across = Math.ceil(w / tw), down = Math.ceil(hh / tl), per = across * down;
    for (let p = 0; p < planes; p++) for (let ty = 0; ty < down; ty++) for (let tx = 0; tx < across; tx++) {
      const k = p * per + ty * across + tx; if (k >= offs.length) break;
      const len = tRow * tl, raw = await decomp(offs[k], cnts ? cnts[k] : len, len);
      const data = raw.length >= len ? raw : (() => { const a = new Uint8Array(len); a.set(raw); return a; })();
      const cw = Math.min(tw, w - tx * tw) * Bp;
      for (let r = 0; r < tl; r++) {
        const y = ty * tl + r; if (y >= hh) break;
        fixRow(data, r * tRow, tRow);
        buf[p].set(data.subarray(r * tRow, r * tRow + cw), y * rowBytes + tx * tw * Bp);
      }
    }
  }
  // Abtastwerte lesen und auf 0..255 bringen
  const max = (1 << bps) - 1, hi16 = le ? 1 : 0;
  const S = (x, y, s) => {
    const p = planar === 2 ? s : 0, bit = (planar === 2 ? x : x * spp + s) * bps, a = buf[p], o = y * rowBytes + (bit >> 3);
    return bps === 8 ? a[o] : bps === 16 ? a[o + hi16] : (a[o] >> (8 - bps - (bit & 7))) & max;
  };
  const N = bps <= 8 ? v => v * 255 / max : v => v;
  const raw = (x, y, s) => { const p = planar === 2 ? s : 0, bit = (planar === 2 ? x : x * spp + s) * bps, a = buf[p], o = y * rowBytes + (bit >> 3); return bps === 8 ? a[o] : (a[o] >> (8 - bps - (bit & 7))) & max; };
  let cmap = null;
  if (photo === 3) { const cm = tags[320] || [], m = 1 << bps; cmap = []; for (let i = 0; i < m; i++) cmap.push([(cm[i] || 0) >> 8, (cm[m + i] || 0) >> 8, (cm[2 * m + i] || 0) >> 8]); }
  const aS = spp > base && (extra[0] === 1 || extra[0] === 2) ? base : -1, assoc = extra[0] === 1;
  const out = new ImageData(w, hh), d = out.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; let r, gg, bl;
    if (photo === 2) { r = N(S(x, y, 0)); gg = N(S(x, y, 1)); bl = N(S(x, y, 2)); }
    else if (photo === 3) { [r, gg, bl] = cmap[raw(x, y, 0)] || [0, 0, 0]; }
    else if (photo === 5) { const c = N(S(x, y, 0)), m = N(S(x, y, 1)), ye = N(S(x, y, 2)), k = N(S(x, y, 3)), kk = (255 - k) / 255; r = (255 - c) * kk; gg = (255 - m) * kk; bl = (255 - ye) * kk; }
    else { const v = N(S(x, y, 0)); r = gg = bl = photo === 0 ? 255 - v : v; }
    let a = 255;
    if (aS >= 0) { a = N(S(x, y, aS)); if (assoc && a > 0 && a < 255) { const f = 255 / a; r = Math.min(255, r * f); gg = Math.min(255, gg * f); bl = Math.min(255, bl * f); } }
    d[o] = r; d[o + 1] = gg; d[o + 2] = bl; d[o + 3] = a;
  }
  return out;
}

// ------------------------------------------------ TIFF schreiben (LZW; Palette, Graustufen, RGB oder RGB + Alpha)
// o: { pal, idx } | { gray: true } | { key } (transparente Farbe → Alphakanal) | {} (RGB)
function encodeTIFF(img, o = {}) {
  const w = img.width, hh = img.height, d = img.data;
  const n = o.pal ? o.pal.length : 0, bps = o.pal ? (n <= 2 ? 1 : n <= 16 ? 4 : 8) : 8, spp = o.pal || o.gray ? 1 : o.key ? 4 : 3;
  const photo = o.pal ? 3 : o.gray ? 1 : 2, rowBytes = Math.ceil(w * spp * bps / 8), k = keyOf(o.key);
  const fillRow = (a, off, y) => {
    if (o.pal) { const i0 = y * w; if (bps === 8) a.set(o.idx.subarray(i0, i0 + w), off); else for (let x = 0; x < w; x++) a[off + (x * bps >> 3)] |= o.idx[i0 + x] << (8 - bps - (x * bps & 7)); return; }
    for (let x = 0, i = y * w * 4, p = off; x < w; x++, i += 4) {
      if (o.gray) { a[p++] = d[i]; continue; }
      a[p++] = d[i]; a[p++] = d[i + 1]; a[p++] = d[i + 2];
      if (o.key) a[p++] = (d[i] << 16 | d[i + 1] << 8 | d[i + 2]) === k ? 0 : 255;
    }
  };
  const rps = Math.max(1, Math.min(hh, Math.floor(65536 / rowBytes))), strips = [];
  for (let y = 0; y < hh; y += rps) {
    const rows = Math.min(rps, hh - y), raw = new Uint8Array(rows * rowBytes);
    for (let r = 0; r < rows; r++) fillRow(raw, r * rowBytes, y + r);
    strips.push(tiffLZWEncode(raw));
  }
  let pos = 8; const offs = [], cnts = [];
  for (const s of strips) { offs.push(pos); cnts.push(s.length); pos += s.length + (s.length & 1); }
  const cmap = o.pal ? (() => { const m = 1 << bps, a = new Array(3 * m).fill(0); o.pal.forEach((c, i) => { a[i] = c[0] * 257; a[m + i] = c[1] * 257; a[2 * m + i] = c[2] * 257; }); return a; })() : null;
  const sw = [...'RetroPaint'].map(c => c.charCodeAt(0)).concat(0);
  const tags = [[254, 4, [0]], [256, 4, [w]], [257, 4, [hh]], [258, 3, new Array(spp).fill(bps)], [259, 3, [5]], [262, 3, [photo]], [273, 4, offs], [277, 3, [spp]],
    [278, 4, [rps]], [279, 4, cnts], [282, 5, [72]], [283, 5, [72]], [284, 3, [1]], [296, 3, [2]], [305, 2, sw]];
  if (cmap) tags.push([320, 3, cmap]);
  if (o.key) tags.push([338, 3, [2]]);
  const TS = { 2: 1, 3: 2, 4: 4, 5: 8 }, ifdPos = pos;
  let extraPos = ifdPos + 2 + tags.length * 12 + 4, total = extraPos;
  for (const [, ty, v] of tags) { const bytes = TS[ty] * v.length; if (bytes > 4) total += bytes + (bytes & 1); }
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  out[0] = out[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, ifdPos, true);
  strips.forEach((s, i) => out.set(s, offs[i]));
  dv.setUint16(ifdPos, tags.length, true);
  const wv = (at, ty, v) => { if (ty === 2) out[at] = v; else if (ty === 3) dv.setUint16(at, v, true); else if (ty === 4) dv.setUint32(at, v, true); else { dv.setUint32(at, v, true); dv.setUint32(at + 4, 1, true); } };
  tags.forEach(([tag, ty, v], i) => {
    const e = ifdPos + 2 + i * 12, bytes = TS[ty] * v.length;
    dv.setUint16(e, tag, true); dv.setUint16(e + 2, ty, true); dv.setUint32(e + 4, v.length, true);
    let at = e + 8;
    if (bytes > 4) { dv.setUint32(e + 8, extraPos, true); at = extraPos; extraPos += bytes + (bytes & 1); }
    v.forEach((x, j) => wv(at + j * TS[ty], ty, x));
  });
  dv.setUint32(ifdPos + 2 + tags.length * 12, 0, true);
  return new Blob([out], { type: 'image/tiff' });
}

// ------------------------------------------------ Auflösung (dpi) im Dateikopf
const DPI_TYPES = ['png', 'jpg', 'bmp', 'pcx', 'tif'];
const dpiOk = v => v >= 10 && v <= 20000 ? Math.round(v) : null;
const bytesAre = (u8, p, s) => p + s.length <= u8.length && [...s].every((c, i) => u8[p + i] === c.charCodeAt(0));
// Einträge der ersten IFD einer TIFF-Struktur ab base (auch in JPEG-Exif): tag -> { type, at = Position der Werte }
function tiffIFD(u8, base) {
  if (!bytesAre(u8, base, 'II*\0') && !bytesAre(u8, base, 'MM\0*')) return null;
  const le = u8[base] === 0x49, dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), ifd = base + dv.getUint32(base + 4, le);
  if (ifd + 2 > u8.length) return null;
  const m = new Map(), n = dv.getUint16(ifd, le);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12; if (e + 12 > u8.length) break;
    const type = dv.getUint16(e + 2, le), size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 }[type] || 0) * dv.getUint32(e + 4, le);
    m.set(dv.getUint16(e, le), { type, at: size > 4 ? base + dv.getUint32(e + 8, le) : e + 8 });
  }
  return { m, dv, le };
}
function tiffDpi(u8, base) {
  const t = tiffIFD(u8, base); if (!t) return null;
  const r = t.m.get(282), u = t.m.get(296); if (!r || r.type !== 5 || r.at + 8 > u8.length) return null;
  const den = t.dv.getUint32(r.at + 4, t.le), v = den ? t.dv.getUint32(r.at, t.le) / den : 0, unit = u && u.type === 3 ? t.dv.getUint16(u.at, t.le) : 2;
  return unit === 2 ? dpiOk(v) : unit === 3 ? dpiOk(v * 2.54) : null;
}
// Liefert die gespeicherte Auflösung in dpi oder null (PNG pHYs, JPEG JFIF/Exif, TIFF, BMP, PCX)
function readDpi(u8) {
  try {
    const n = u8.length, dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (bytesAre(u8, 0, '\x89PNG')) {
      for (let p = 8; p + 12 <= n;) {
        const len = dv.getUint32(p);
        if (bytesAre(u8, p + 4, 'pHYs') && p + 17 <= n) return u8[p + 16] === 1 ? dpiOk(dv.getUint32(p + 8) * 0.0254) : null;
        if (bytesAre(u8, p + 4, 'IDAT')) break;
        p += 12 + len;
      }
      return null;
    }
    if (u8[0] === 0xFF && u8[1] === 0xD8) {
      let exif = null;
      for (let p = 2; p + 4 <= n && u8[p] === 0xFF;) {
        const mk = u8[p + 1], len = dv.getUint16(p + 2);
        if (mk === 0xDA || mk === 0xD9) break;
        if (mk === 0xE0 && bytesAre(u8, p + 4, 'JFIF\0') && p + 16 <= n) {
          const unit = u8[p + 11], x = dv.getUint16(p + 12);
          if (unit === 1) return dpiOk(x); if (unit === 2) return dpiOk(x * 2.54);
        }
        if (mk === 0xE1 && exif == null && bytesAre(u8, p + 4, 'Exif\0\0')) exif = tiffDpi(u8, p + 10);
        p += 2 + len;
      }
      return exif;
    }
    if (bytesAre(u8, 0, 'II*\0') || bytesAre(u8, 0, 'MM\0*')) return tiffDpi(u8, 0);
    if (n >= 46 && bytesAre(u8, 0, 'BM') && dv.getUint32(14, true) >= 40) return dpiOk(dv.getInt32(38, true) * 0.0254);
    // PCX: manche Programme schreiben hier die Bildschirmgröße (640 × 480) – nur gleiche Werte gelten als dpi
    if (n >= 128 && u8[0] === 10 && u8[2] === 1 && dv.getUint16(12, true) === dv.getUint16(14, true)) return dpiOk(dv.getUint16(12, true));
  } catch (e) {}
  return null;
}
// Schreibt die Auflösung in eine fertig kodierte Datei
async function patchDpi(blob, ext, dpi) {
  if (!dpi || !DPI_TYPES.includes(ext)) return blob;
  const u8 = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(u8.buffer), d = Math.min(65535, Math.round(dpi)), ppm = Math.round(dpi / 0.0254), type = blob.type;
  if (ext === 'png') {
    if (!bytesAre(u8, 0, '\x89PNG') || !bytesAre(u8, 12, 'IHDR')) return blob;
    for (let p = 8; p + 12 <= u8.length;) {
      const len = dv.getUint32(p);
      if (bytesAre(u8, p + 4, 'pHYs') && len === 9) { dv.setUint32(p + 8, ppm); dv.setUint32(p + 12, ppm); u8[p + 16] = 1; dv.setUint32(p + 17, crc32(u8, p + 4, p + 17)); return new Blob([u8], { type }); }
      if (bytesAre(u8, p + 4, 'IDAT')) break;
      p += 12 + len;
    }
    const c = new Uint8Array(21), cv = new DataView(c.buffer);
    cv.setUint32(0, 9); c.set([0x70, 0x48, 0x59, 0x73], 4); cv.setUint32(8, ppm); cv.setUint32(12, ppm); c[16] = 1; cv.setUint32(17, crc32(c, 4, 17));
    return new Blob([u8.subarray(0, 33), c, u8.subarray(33)], { type });
  }
  if (ext === 'jpg') {
    if (u8[0] !== 0xFF || u8[1] !== 0xD8) return blob;
    if (u8[2] === 0xFF && u8[3] === 0xE0 && bytesAre(u8, 6, 'JFIF\0')) { u8[13] = 1; dv.setUint16(14, d); dv.setUint16(16, d); return new Blob([u8], { type }); }
    const app0 = new Uint8Array([0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 1, d >> 8, d & 255, d >> 8, d & 255, 0, 0]);
    return new Blob([u8.subarray(0, 2), app0, u8.subarray(2)], { type });
  }
  if (ext === 'bmp' && bytesAre(u8, 0, 'BM')) { dv.setInt32(38, ppm, true); dv.setInt32(42, ppm, true); }
  else if (ext === 'pcx' && u8[0] === 10) { dv.setUint16(12, d, true); dv.setUint16(14, d, true); }
  else if (ext === 'tif') {
    const t = tiffIFD(u8, 0); if (!t) return blob;
    for (const tag of [282, 283]) { const r = t.m.get(tag); if (r && r.type === 5) { dv.setUint32(r.at, d, t.le); dv.setUint32(r.at + 4, 1, t.le); } }
    const u = t.m.get(296); if (u && u.type === 3) dv.setUint16(u.at, 2, t.le);
  } else return blob;
  return new Blob([u8], { type });
}
