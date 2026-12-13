'use strict';
// ---------------------------------------------------------------- Werkzeuge
// Reihenfolge wie in der Werkzeugpalette von PSP 4.12 (das Zuschneiden-Werkzeug gab es dort noch nicht; Image > Crop to Selection)
const TOOL_ORDER = ['zoom', 'mover', 'selection', 'freehand', 'wand', 'dropper', 'paintbrush', 'clone', 'replacer', 'retouch', 'eraser', 'airbrush', 'fill', 'text', 'line', 'shapes'];
const TOOL_INFO = {
  zoom: ['Zoom|Zoom', 'Linksklick vergrößert, Rechtsklick verkleinert|Left click zooms in, right click zooms out'],
  crop: ['Zuschneiden|Crop', 'Rechteck aufziehen, dann doppelt hineinklicken (oder Eingabetaste) zum Zuschneiden|Drag a rectangle, then double-click inside (or press Enter) to crop'],
  mover: ['Verschieben|Mover', 'Auswahl mit links verschieben (rechts: nur den Rahmen); ohne Auswahl: Bildausschnitt verschieben|Drag selection with left button (right: marquee only); without selection: scroll the image'],
  selection: ['Auswahl|Selection', 'Bereich aufziehen. Umschalt = hinzufügen, Strg = entfernen, in der Auswahl ziehen = verschieben|Drag to select. Shift = add, Ctrl = remove, drag inside = move'],
  freehand: ['Freihandauswahl|Freehand', 'Umriss zeichnen. Umschalt = hinzufügen, Strg = entfernen|Draw an outline. Shift = add, Ctrl = remove'],
  wand: ['Zauberstab|Magic Wand', 'Klicken, um ähnliche Farben auszuwählen. Umschalt = hinzufügen, Strg = entfernen|Click to select similar colors. Shift = add, Ctrl = remove'],
  dropper: ['Pipette|Dropper', 'Links: Vordergrundfarbe, rechts: Hintergrundfarbe aufnehmen|Left: pick foreground color, right: pick background color'],
  paintbrush: ['Pinsel|Paintbrush', 'Malen: links Vordergrund-, rechts Hintergrundfarbe|Paint: left = foreground, right = background color'],
  clone: ['Klonpinsel|Clone Brush', 'Rechtsklick (oder Umschalt+Klick) setzt die Quelle, dann mit links malen|Right click (or Shift+click) sets the source, then paint with the left button'],
  replacer: ['Farbe ersetzen|Color Replacer', 'Links: Hintergrund- durch Vordergrundfarbe ersetzen, rechts umgekehrt. Doppelklick: ganzes Bild/Auswahl|Left: replace background with foreground color, right: vice versa. Double-click: whole image/selection'],
  retouch: ['Retuschieren|Retouch', 'Bereiche aufhellen, abdunkeln, verwischen, schärfen usw.|Lighten, darken, smudge, sharpen etc.'],
  eraser: ['Radierer|Eraser', 'Links: mit Hintergrundfarbe radieren, rechts: mit Vordergrundfarbe|Left: erase to background color, right: to foreground color'],
  airbrush: ['Airbrush|Airbrush', 'Sprühen: Farbe sammelt sich, solange die Taste gedrückt ist|Spray: color builds up while the button is held'],
  fill: ['Füllen|Flood Fill', 'Klicken zum Füllen: links Vordergrund-, rechts Hintergrundfarbe|Click to fill: left = foreground, right = background color'],
  text: ['Text|Text', 'Klicken, um Text einzufügen; Text lässt sich danach verschieben|Click to add text; drag it afterwards to move it'],
  line: ['Linie|Line', 'Linie ziehen: links Vordergrund-, rechts Hintergrundfarbe (Umschalt: 45°-Schritte)|Drag a line: left = foreground, right = background (Shift: 45° steps)'],
  shapes: ['Formen|Shapes', 'Form aufziehen: links Vordergrund-, rechts Hintergrundfarbe|Drag a shape: left = foreground, right = background color'],
};
const BRUSH_DEF = { shape: 'round', size: 10, opacity: 100, hardness: 50, density: 100, step: 25, paper: 'none' };
const TOOL_DEFAULTS = {
  selection: { type: 'rect', feather: 0, aa: false }, freehand: { type: 'free', feather: 0, aa: false }, wand: { match: 'rgb', tol: 10, feather: 0 },
  paintbrush: { ...BRUSH_DEF }, clone: { ...BRUSH_DEF, size: 20, aligned: true }, replacer: { ...BRUSH_DEF, size: 20, tol: 20 },
  retouch: { ...BRUSH_DEF, size: 20, opacity: 50, mode: 'lighten' }, eraser: { ...BRUSH_DEF, size: 20, hardness: 100 },
  airbrush: { ...BRUSH_DEF, size: 30, hardness: 0, opacity: 60 },
  fill: { match: 'rgb', tol: 10, style: 'solid', angle: 0, cx: 50, cy: 50, opacity: 100, paper: 'none', pattern: 0 },
  line: { type: 'normal', width: 1, aa: true }, shapes: { type: 'rect', style: 'outline', width: 1, aa: true },
  text: { font: 'DejaVu Sans', size: 24, bold: false, italic: false, underline: false, strike: false, align: 'left', aa: true, floating: true, text: '' },
};
const MATCH_MODES = [['none', 'Keine|None'], ['rgb', 'RGB-Wert|RGB Value'], ['hue', 'Farbton|Hue'], ['bright', 'Helligkeit|Brightness']];
const SEL_TYPES = [['rect', 'Rechteck|Rectangle'], ['square', 'Quadrat|Square'], ['ellipse', 'Ellipse|Ellipse'], ['circle', 'Kreis|Circle']];
const O_FEATHER = { k: 'feather', l: '&Weiche Kante:|&Feather:', min: 0, max: 200 }, O_AA = { k: 'aa', t: 'check', l: '&Glätten|&Antialias' };
const TOOL_UI = {
  selection: [{ k: 'type', t: 'select', l: 'Auswahl&typ:|Selection &type:', o: SEL_TYPES }, O_FEATHER, O_AA],
  freehand: [{ k: 'type', t: 'select', l: 'Auswahl&typ:|Selection &type:', o: [['free', 'Freihand|Freehand'], ['p2p', 'Punkt zu Punkt|Point to point']] }, O_FEATHER, O_AA],
  wand: [{ k: 'match', t: 'select', l: '&Vergleichsmodus:|&Match mode:', o: MATCH_MODES.slice(1) }, { k: 'tol', l: '&Toleranz:|&Tolerance:', min: 0, max: 200 }, O_FEATHER],
  clone: [{ k: 'aligned', t: 'check', l: '&Ausgerichtet (sonst nicht ausgerichtet)|&Aligned (otherwise non-aligned)' }],
  replacer: [{ k: 'tol', l: '&Toleranz:|&Tolerance:', min: 0, max: 200 }],
  retouch: [{ k: 'mode', t: 'select', l: '&Retuschiermodus:|&Retouch mode:', o: RETOUCH_MODES }],
  fill: [{ k: 'match', t: 'select', l: '&Vergleichsmodus:|&Match mode:', o: MATCH_MODES }, { k: 'tol', l: '&Toleranz:|&Tolerance:', min: 0, max: 200 },
    { k: 'style', t: 'select', l: '&Füllstil:|Fill &style:', o: [['solid', 'Volltonfarbe|Solid color'], ['linear', 'Linearer Verlauf|Linear gradient'], ['rect', 'Rechteckiger Verlauf|Rectangular gradient'], ['sunburst', 'Kreisförmiger Verlauf|Sunburst gradient'], ['pattern', 'Muster (aus Bild)|Pattern (from image)']] },
    { k: 'angle', l: 'Ric&htung (°):|Di&rection (°):', min: 0, max: 359, show: o => o.style === 'linear' },
    { k: 'cx', l: 'Mitte hori&z. (%):|Center hori&z. (%):', min: 0, max: 100, show: o => o.style === 'rect' || o.style === 'sunburst' },
    { k: 'cy', l: 'Mitte &vert. (%):|Center &vert. (%):', min: 0, max: 100, show: o => o.style === 'rect' || o.style === 'sunburst' },
    { k: 'pattern', t: 'pattern', l: '&Musterbild:|&Pattern image:', show: o => o.style === 'pattern' },
    { k: 'opacity', l: '&Deckfähigkeit:|&Opacity:', min: 1, max: 100 }, { k: 'paper', t: 'select', l: '&Papier:|&Paper:', o: PAPERS }],
  line: [{ k: 'type', t: 'select', l: 'Linien&typ:|Line &type:', o: [['normal', 'Normal|Normal'], ['bezier', 'Bézierkurve|Bezier curve'], ['free', 'Freihand|Freehand']] }, { k: 'width', l: '&Breite:|&Width:', min: 1, max: 100 }, O_AA],
  shapes: [{ k: 'type', t: 'select', l: '&Form:|&Shape:', o: SEL_TYPES }, { k: 'style', t: 'select', l: 'S&til:|St&yle:', o: [['outline', 'Umriss|Outlined'], ['fill', 'Gefüllt|Filled']] }, { k: 'width', l: 'Linien&breite:|Line &width:', min: 1, max: 100 }, O_AA],
};
const BRUSH_TOOLS = ['paintbrush', 'clone', 'replacer', 'retouch', 'eraser', 'airbrush'];

// ------------------------------------------------ Hilfsfunktionen
// Mal- und Zeichenfarbe; in Palettenbildern die nächste Palettenfarbe
const toolColor = btn => { const c = btn === 2 ? app.bg : app.fg, d = app.doc; return !d ? c.slice() : d.maskEdit ? grayOf(c) : d.effColor(c).slice(); };
const maskify = c => { const d = app.doc; return !d ? c : d.maskEdit ? grayOf(c) : d.effColor(c); };
const selMode = e => e.shiftKey ? 'add' : (e.ctrlKey || e.metaKey) ? 'sub' : 'replace';
const insideSel = (doc, p) => !!doc.sel && doc.sel.at(p.x, p.y) >= 128;
const inFloatBox = (doc, p) => { const f = doc.floating; return !!f && p.x >= f.x && p.y >= f.y && p.x < f.x + f.img.width && p.y < f.y + f.img.height; };
const snapPx = p => ({ x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 });
function brushParams(o) {
  return { tip: makeTip(o.shape, o.size, o.hardness), opacity: o.opacity / 100, density: o.density / 100, step: o.step / 100, paper: paperTile(o.paper) };
}
function applySel(doc, s, mode) {
  doc.begin(T('Auswahl|Selection'));
  s = s ? s.clipTo(doc.w, doc.h) : null;
  doc.sel = combineSel(doc.sel, s, mode, doc.w, doc.h);
  doc.end(); doc.redraw(); app.updateStatus();
}
function strokeDashed(g, z, pathFn) {
  g.lineWidth = 1 / z; g.setLineDash([]); g.strokeStyle = '#fff'; g.beginPath(); pathFn(g); g.stroke();
  g.setLineDash([4 / z, 4 / z]); g.strokeStyle = '#000'; g.beginPath(); pathFn(g); g.stroke(); g.setLineDash([]);
}
const geomPath = geo => g => { if (geo.kind === 'rect') g.rect(geo.x, geo.y, geo.w, geo.h); else g.ellipse(geo.cx, geo.cy, Math.max(0.01, geo.rx), Math.max(0.01, geo.ry), 0, 0, Math.PI * 2); };
function maskBounds(m, W, H) { const s = Selection.fromFull(m, W, H); return s ? { x: s.x, y: s.y, w: s.w, h: s.h } : null; }

// Zeichnet mit Canvas-Pfaden und überträgt die Deckung (Auswahl/Maske beachtet) ins Bild
function drawCoverage(doc, label, drawFn, color, aa, bb, opacity = 1) {
  const W = doc.w, H = doc.h;
  let x0 = 0, y0 = 0, x1 = W, y1 = H;
  if (bb) { x0 = clamp(Math.floor(bb.x), 0, W); y0 = clamp(Math.floor(bb.y), 0, H); x1 = clamp(Math.ceil(bb.x + bb.w), 0, W); y1 = clamp(Math.ceil(bb.y + bb.h), 0, H); }
  const w = x1 - x0, hh = y1 - y0; if (w <= 0 || hh <= 0) return;
  const c = newCanvas(w, hh), g = c.getContext('2d', { willReadFrequently: true });
  g.translate(-x0, -y0); g.fillStyle = '#000'; g.strokeStyle = '#000'; drawFn(g);
  const a = g.getImageData(0, 0, w, hh).data;
  doc.begin(label);
  const d = doc.target.data, wts = doc.weights();
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let k = a[(y * w + x) * 4 + 3]; if (!k) continue;
    if (!aa || doc.noAA) { if (k < 128) continue; k = 255; }
    const p = (y + y0) * W + x + x0; if (wts) k = k * wts[p] / 255; if (!k) continue;
    const i = p * 4, kk = k / 255 * opacity;
    d[i] += (color[0] - d[i]) * kk; d[i + 1] += (color[1] - d[i + 1]) * kk; d[i + 2] += (color[2] - d[i + 2]) * kk;
  }
  doc.refresh({ x: x0, y: y0, w, h: hh }); doc.end();
}
function makeFillStyle(o, b, c0, c1, doc) {
  const mix = t => { t = clamp(t, 0, 1); return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t]; };
  const cx = b.x + b.w * o.cx / 100, cy = b.y + b.h * o.cy / 100;
  switch (o.style) {
    case 'linear': {
      const a = o.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), mx = b.x + b.w / 2, my = b.y + b.h / 2, ext = (Math.abs(dx) * b.w + Math.abs(dy) * b.h) / 2 || 1;
      return (x, y) => mix(0.5 + ((x + 0.5 - mx) * dx + (y + 0.5 - my) * dy) / (2 * ext));
    }
    case 'rect': {
      const hw = Math.max(cx - b.x, b.x + b.w - cx) || 1, hh = Math.max(cy - b.y, b.y + b.h - cy) || 1;
      return (x, y) => mix(Math.max(Math.abs(x + 0.5 - cx) / hw, Math.abs(y + 0.5 - cy) / hh));
    }
    case 'sunburst': {
      const R = Math.max(Math.hypot(cx - b.x, cy - b.y), Math.hypot(b.x + b.w - cx, cy - b.y), Math.hypot(cx - b.x, b.y + b.h - cy), Math.hypot(b.x + b.w - cx, b.y + b.h - cy)) || 1;
      return (x, y) => mix(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / R);
    }
    case 'pattern': {
      const pd = app.docs().find(d => d.id === o.pattern) || doc, s = pd === doc ? doc.before : pd.img.data, pw = pd.w, ph = pd.h;
      return (x, y) => { const i = ((y % ph) * pw + (x % pw)) * 4; return [s[i], s[i + 1], s[i + 2]]; };
    }
  }
  return () => c0;
}

// Verschieben einer Auswahl (gemeinsam für Verschieben-, Auswahl-, Text-Werkzeug)
const SelDrag = {
  active: null,
  start(v, p, btn) {
    const doc = v.doc;
    doc.begin(T('Auswahl verschieben|Move Selection'), true);
    if (btn === 0) { if (!doc.floating) doc.floatSel(app.bg); } else doc.defloat();
    this.active = { doc, p0: p, btn, f0: doc.floating, s0: doc.sel };
  },
  move(p) {
    const a = this.active; if (!a || !a.s0) return;
    const dx = Math.round(p.x - a.p0.x), dy = Math.round(p.y - a.p0.y);
    if (a.btn === 0 && a.f0) a.doc.moveFloating(a.f0, a.s0, dx, dy); else { a.doc.sel = a.s0.translate(dx, dy); a.doc.redraw(); }
    app.status2(`${dx}, ${dy}`);
  },
  end() { const a = this.active; if (!a) return; this.active = null; a.doc.end(); }
};
function selectionLike(extra) {
  return Object.assign({
    move(v, e, p) { if (this.moving) SelDrag.move(p); },
    up() { if (this.moving) { this.moving = false; SelDrag.end(); } },
    cursor(v, p) { return insideSel(v.doc, p) ? 'move' : null; },
  }, extra);
}

const TOOLS = {
  zoom: { down(v, e, p, btn) { v.zoomStep(btn === 2 ? -1 : 1, p); } },

  mover: {
    down(v, e, p, btn) {
      if (v.doc.sel) SelDrag.start(v, p, btn);
      else this.pan = { x: e.clientX, y: e.clientY, sl: v.scroller.scrollLeft, st: v.scroller.scrollTop };
    },
    move(v, e, p) {
      if (SelDrag.active) SelDrag.move(p);
      else if (this.pan) { v.scroller.scrollLeft = this.pan.sl - (e.clientX - this.pan.x); v.scroller.scrollTop = this.pan.st - (e.clientY - this.pan.y); }
    },
    up() { SelDrag.end(); this.pan = null; },
    cursor: () => 'move',
  },

  crop: {
    rect: null, rdoc: null,
    ip(v, p) { return { x: clamp(Math.round(p.x), 0, v.doc.w), y: clamp(Math.round(p.y), 0, v.doc.h) }; },
    down(v, e, p) {
      const q = this.ip(v, p), r = this.rect;
      if (r && this.rdoc === v.doc && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) this.drag = { mode: 'move', p0: q, r0: { ...r } };
      else { this.rdoc = v.doc; this.drag = { mode: 'new', p0: q }; this.rect = { x: q.x, y: q.y, w: 0, h: 0 }; }
      v.redraw();
    },
    move(v, e, p) {
      const d = this.drag; if (!d) return; const q = this.ip(v, p);
      if (d.mode === 'new') this.rect = { x: Math.min(d.p0.x, q.x), y: Math.min(d.p0.y, q.y), w: Math.abs(q.x - d.p0.x), h: Math.abs(q.y - d.p0.y) };
      else this.rect = { ...d.r0, x: clamp(d.r0.x + q.x - d.p0.x, 0, v.doc.w - d.r0.w), y: clamp(d.r0.y + q.y - d.p0.y, 0, v.doc.h - d.r0.h) };
      app.status2(`${this.rect.x}, ${this.rect.y} – ${this.rect.w} x ${this.rect.h}`); v.redraw();
    },
    up(v) { this.drag = null; if (this.rect && (this.rect.w < 1 || this.rect.h < 1)) this.rect = null; v.redraw(); app.renderControls(); },
    dbl(v, e, p) { const r = this.rect; if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) this.apply(v.doc); },
    key(e) {
      if (e.key === 'Enter' && this.rect) { this.apply(app.doc); return true; }
      if (e.key === 'Escape' && this.rect) { this.rect = null; if (app.doc) app.doc.redraw(); app.renderControls(); return true; }
    },
    apply(doc) {
      const r = this.rect; if (!doc || !r || r.w < 1 || r.h < 1 || this.rdoc !== doc) return;
      this.rect = null; doc.transform(T('Zuschneiden|Crop'), img => cropImageData(img, r.x, r.y, r.w, r.h)); app.renderControls();
    },
    overlay(g, v) {
      const r = this.rect; if (!r || this.rdoc !== v.doc) return;
      g.fillStyle = 'rgba(0,0,0,.3)'; const W = v.doc.w, H = v.doc.h;
      g.fillRect(0, 0, W, r.y); g.fillRect(0, r.y + r.h, W, H - r.y - r.h); g.fillRect(0, r.y, r.x, r.h); g.fillRect(r.x + r.w, r.y, W - r.x - r.w, r.h);
      strokeDashed(g, v.zoom, c => c.rect(r.x, r.y, r.w, r.h));
    },
    reset() { this.rect = null; this.drag = null; },
  },

  selection: selectionLike({
    down(v, e, p, btn) {
      const doc = v.doc, mode = selMode(e);
      if (mode === 'replace' && insideSel(doc, p)) { this.moving = true; SelDrag.start(v, p, btn); return; }
      if (btn === 2) return;
      this.drag = { v, p0: p, p1: p, mode };
    },
    move(v, e, p) {
      if (this.moving) { SelDrag.move(p); return; }
      const d = this.drag; if (!d) return; d.p1 = p;
      const geo = shapeGeom(app.opts.selection.type, Math.round(d.p0.x), Math.round(d.p0.y), Math.round(p.x), Math.round(p.y));
      app.status2(geo.kind === 'rect' ? `${geo.w} x ${geo.h}` : `${geo.rx * 2} x ${geo.ry * 2}`); v.redraw();
    },
    up(v) {
      if (this.moving) { this.moving = false; SelDrag.end(); return; }
      const d = this.drag; if (!d) return; this.drag = null;
      const o = app.opts.selection, moved = Math.abs(d.p1.x - d.p0.x) >= 1 || Math.abs(d.p1.y - d.p0.y) >= 1;
      if (!moved) { if (d.mode === 'replace' && (v.doc.sel || v.doc.floating)) app.run('selnone'); v.redraw(); return; }
      applySel(v.doc, featherSel(shapeSel(o.type, d.p0.x, d.p0.y, d.p1.x, d.p1.y, o.aa), o.feather), d.mode);
    },
    overlay(g, v) {
      const d = this.drag; if (!d || d.v !== v) return;
      strokeDashed(g, v.zoom, geomPath(shapeGeom(app.opts.selection.type, Math.round(d.p0.x), Math.round(d.p0.y), Math.round(d.p1.x), Math.round(d.p1.y))));
    },
    reset() { this.drag = null; },
  }),

  freehand: selectionLike({
    down(v, e, p, btn) {
      const o = app.opts.freehand;
      if (o.type === 'p2p' && this.pts && this.v === v) { if (btn === 2) { this.finish(); return; } this.pts.push(p); v.redraw(); return; }
      const mode = selMode(e);
      if (mode === 'replace' && insideSel(v.doc, p)) { this.moving = true; SelDrag.start(v, p, btn); return; }
      if (btn === 2) return;
      this.v = v; this.mode = mode; this.pts = [p]; this.hoverP = null; this.dragging = o.type === 'free';
      if (!this.dragging) app.hint(T('Punkte setzen; Doppelklick, Rechtsklick oder Eingabetaste schließt die Auswahl|Click points; double-click, right-click or Enter closes the selection'));
    },
    move(v, e, p) { if (this.moving) { SelDrag.move(p); return; } if (this.dragging && this.pts) { this.pts.push(p); v.redraw(); } },
    hover(v, e, p) { if (this.pts && !this.dragging) { this.hoverP = p; v.redraw(); } },
    up() { if (this.moving) { this.moving = false; SelDrag.end(); return; } if (this.dragging) { this.dragging = false; this.finish(); } },
    dbl() { if (this.pts && app.opts.freehand.type === 'p2p') this.finish(); },
    key(e) {
      if (e.key === 'Escape' && this.pts) { const v = this.v; this.reset(); if (v) v.redraw(); return true; }
      if (e.key === 'Enter' && this.pts) { this.finish(); return true; }
    },
    finish() {
      const pts = this.pts, v = this.v; this.pts = null; this.dragging = false; if (!pts || !v) return;
      const o = app.opts.freehand, s = polySel(pts, o.aa);
      if (!s) { if (this.mode === 'replace') app.run('selnone'); v.redraw(); return; }
      applySel(v.doc, featherSel(s, o.feather), this.mode);
    },
    overlay(g, v) {
      if (!this.pts || this.v !== v) return;
      const pts = this.hoverP && !this.dragging ? [...this.pts, this.hoverP] : this.pts;
      strokeDashed(g, v.zoom, c => pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    },
    cursor(v, p) { return !this.pts && insideSel(v.doc, p) ? 'move' : null; },
    reset() { this.pts = null; this.dragging = false; this.hoverP = null; },
  }),

  wand: selectionLike({
    down(v, e, p, btn) {
      const doc = v.doc, mode = selMode(e);
      if (mode === 'replace' && insideSel(doc, p)) { this.moving = true; SelDrag.start(v, p, btn); return; }
      if (btn === 2) return;
      const x = Math.floor(p.x), y = Math.floor(p.y); if (x < 0 || y < 0 || x >= doc.w || y >= doc.h) return;
      const o = app.opts.wand, d = doc.target.data, i = (y * doc.w + x) * 4;
      const m = floodMask(d, doc.w, doc.h, x, y, matchFn(o.match, o.tol, [d[i], d[i + 1], d[i + 2]]));
      applySel(doc, featherSel(Selection.fromFull(m, doc.w, doc.h), o.feather), mode);
    },
  }),

  dropper: {
    down(v, e, p, btn) { this.btn = btn; this.pick(v, p); },
    move(v, e, p) { this.pick(v, p); },
    pick(v, p) { const c = v.doc.pixel(p.x, p.y); if (!c) return; if (this.btn === 2) app.setBG(c); else app.setFG(c); },
  },

  fill: {
    down(v, e, p, btn) {
      const doc = v.doc, x = Math.floor(p.x), y = Math.floor(p.y), W = doc.w, H = doc.h;
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const o = app.opts.fill;
      doc.begin(T('Füllen|Flood Fill'));
      const base = doc.before, wts = doc.weights(), sp = y * W + x;
      if (wts && !wts[sp]) { doc.end(); return; }
      let region = null, bb;
      if (o.match !== 'none') { const i = sp * 4; region = floodMask(base, W, H, x, y, matchFn(o.match, o.tol, [base[i], base[i + 1], base[i + 2]]), wts); bb = maskBounds(region, W, H); }
      else bb = doc.effectRect();
      if (!bb) { doc.end(); return; }
      const c0 = toolColor(btn), c1 = toolColor(btn === 2 ? 0 : 2), op = o.opacity / 100, paper = paperTile(o.paper);
      const colorAt = makeFillStyle(o, bb, c0, c1, doc), d = doc.target.data, gray = doc.maskEdit;
      for (let yy = bb.y; yy < bb.y + bb.h; yy++) for (let xx = bb.x; xx < bb.x + bb.w; xx++) {
        const q = yy * W + xx; let a = region ? region[q] / 255 : 1; if (!a) continue;
        if (wts) { a *= wts[q] / 255; if (!a) continue; }
        a *= op; if (paper) a *= paper[(yy & 127) * 128 + (xx & 127)];
        let c = colorAt(xx, yy); if (gray) c = grayOf(c);
        const i = q * 4; d[i] = base[i] + (c[0] - base[i]) * a; d[i + 1] = base[i + 1] + (c[1] - base[i + 1]) * a; d[i + 2] = base[i + 2] + (c[2] - base[i + 2]) * a;
      }
      doc.refresh(bb); doc.end();
    },
  },

  text: selectionLike({
    down(v, e, p, btn) {
      if (inFloatBox(v.doc, p)) { this.moving = true; SelDrag.start(v, p, 0); return; }
      textDialog(v, p, btn);
    },
    cursor(v, p) { return inFloatBox(v.doc, p) ? 'move' : null; },
  }),

  line: {
    st: null,
    down(v, e, p, btn) {
      const q = snapPx(p), s = this.st;
      if (s && s.stage > 0 && s.v === v) {
        if (s.stage === 1) { s.c1 = q; s.c2 = q; s.stage = 2; app.hint(T('Klicken Sie, um den zweiten Kontrollpunkt zu setzen|Click to set the second control point')); v.redraw(); return; }
        s.c2 = q; this.commit(); return;
      }
      this.st = { v, btn, type: app.opts.line.type, p0: q, p1: q, pts: [q], stage: 0 }; v.redraw();
    },
    move(v, e, p) {
      const s = this.st; if (!s || s.stage > 0) return; let q = snapPx(p);
      if (s.type === 'free') s.pts.push(q);
      else {
        if (e.shiftKey) { const dx = q.x - s.p0.x, dy = q.y - s.p0.y, a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(dx, dy); q = { x: s.p0.x + Math.round(Math.cos(a) * l), y: s.p0.y + Math.round(Math.sin(a) * l) }; }
        s.p1 = q; app.status2(`${Math.round(Math.hypot(q.x - s.p0.x, q.y - s.p0.y))} px`);
      }
      v.redraw();
    },
    hover(v, e, p) { const s = this.st; if (!s || s.stage === 0 || s.v !== v) return; const q = snapPx(p); if (s.stage === 1) { s.c1 = q; s.c2 = q; } else s.c2 = q; v.redraw(); },
    up(v) {
      const s = this.st; if (!s || s.stage > 0) return;
      if (s.type === 'bezier') {
        if (Math.hypot(s.p1.x - s.p0.x, s.p1.y - s.p0.y) < 1) { this.st = null; v.redraw(); return; }
        s.stage = 1; s.c1 = s.p0; s.c2 = s.p1; app.hint(T('Klicken Sie, um den ersten Kontrollpunkt zu setzen|Click to set the first control point')); return;
      }
      this.commit();
    },
    key(e) { if (e.key === 'Escape' && this.st) { const v = this.st.v; this.st = null; v.redraw(); return true; } },
    pathFn(s) {
      return g => {
        if (s.type === 'free') { s.pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); if (s.pts.length === 1) g.lineTo(s.pts[0].x + 0.01, s.pts[0].y); }
        else if (s.type === 'bezier' && s.stage > 0) { g.moveTo(s.p0.x, s.p0.y); g.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.p1.x, s.p1.y); }
        else { g.moveTo(s.p0.x, s.p0.y); g.lineTo(s.p1.x === s.p0.x && s.p1.y === s.p0.y ? s.p1.x + 0.01 : s.p1.x, s.p1.y); }
      };
    },
    commit() {
      const s = this.st; this.st = null; if (!s) return;
      const o = app.opts.line, pts = [s.p0, s.p1, ...(s.pts || []), s.c1, s.c2].filter(Boolean);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
      const m = o.width + 2, pf = this.pathFn(s);
      drawCoverage(s.v.doc, T('Linie|Line'), g => { g.lineWidth = o.width; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pf(g); g.stroke(); },
        toolColor(s.btn), o.aa, { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m });
      app.hint('');
    },
    overlay(g, v) {
      const s = this.st; if (!s || s.v !== v) return; const o = app.opts.line;
      g.strokeStyle = cssColor(toolColor(s.btn)); g.lineWidth = Math.max(o.width, 1 / v.zoom); g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); this.pathFn(s)(g); g.stroke();
      if (s.stage > 0) {
        g.lineWidth = 1 / v.zoom; g.strokeStyle = '#808080'; g.beginPath(); g.moveTo(s.p0.x, s.p0.y); g.lineTo(s.c1.x, s.c1.y); g.moveTo(s.p1.x, s.p1.y); g.lineTo(s.c2.x, s.c2.y); g.stroke();
        g.fillStyle = '#000'; const k = 3 / v.zoom; for (const c of [s.c1, s.c2]) g.fillRect(c.x - k, c.y - k, 2 * k, 2 * k);
      }
    },
    reset() { this.st = null; },
  },

  shapes: {
    down(v, e, p, btn) { this.st = { v, btn, p0: p, p1: p }; },
    geo(s) { return shapeGeom(app.opts.shapes.type, Math.round(s.p0.x), Math.round(s.p0.y), Math.round(s.p1.x), Math.round(s.p1.y)); },
    move(v, e, p) { const s = this.st; if (!s) return; s.p1 = p; const geo = this.geo(s); app.status2(geo.kind === 'rect' ? `${geo.w} x ${geo.h}` : `${geo.rx * 2} x ${geo.ry * 2}`); v.redraw(); },
    pathFn(geo) {
      const o = app.opts.shapes, lw = o.style === 'fill' ? 0 : o.width;
      return g => {
        if (geo.kind === 'rect') g.rect(geo.x + lw / 2, geo.y + lw / 2, Math.max(0, geo.w - lw), Math.max(0, geo.h - lw));
        else g.ellipse(geo.cx, geo.cy, Math.max(0.1, geo.rx - lw / 2), Math.max(0.1, geo.ry - lw / 2), 0, 0, Math.PI * 2);
      };
    },
    up(v) {
      const s = this.st; this.st = null; if (!s) return;
      const o = app.opts.shapes, geo = this.geo(s);
      if (geo.kind === 'rect' ? (geo.w < 1 || geo.h < 1) : (geo.rx < 0.5 || geo.ry < 0.5)) { v.redraw(); return; }
      const pf = this.pathFn(geo), bb = geo.kind === 'rect' ? { x: geo.x - 1, y: geo.y - 1, w: geo.w + 2, h: geo.h + 2 } : { x: geo.cx - geo.rx - 1, y: geo.cy - geo.ry - 1, w: geo.rx * 2 + 2, h: geo.ry * 2 + 2 };
      drawCoverage(v.doc, T('Form|Shape'), g => { g.beginPath(); pf(g); if (o.style === 'fill') g.fill(); else { g.lineWidth = o.width; g.stroke(); } }, toolColor(s.btn), o.aa, bb);
    },
    overlay(g, v) {
      const s = this.st; if (!s || s.v !== v) return; const o = app.opts.shapes, geo = this.geo(s);
      g.beginPath(); this.pathFn(geo)(g);
      if (o.style === 'fill') { g.fillStyle = cssColor(toolColor(s.btn)); g.fill(); }
      else { g.strokeStyle = cssColor(toolColor(s.btn)); g.lineWidth = Math.max(o.width, 1 / v.zoom); g.stroke(); }
    },
    reset() { this.st = null; },
  },
};

// Pinselwerkzeuge
for (const id of BRUSH_TOOLS) {
  TOOLS[id] = {
    brush: true,
    down(v, e, p, btn) {
      const doc = v.doc, o = app.opts[id];
      if (id === 'clone') {
        if (btn === 2 || e.shiftKey) { this.src = { doc, x: Math.floor(p.x), y: Math.floor(p.y) }; this.offset = null; app.status2(T('Klonquelle gesetzt|Clone source set')); v.redraw(); return; }
        if (!this.src || this.src.doc !== doc) { app.hint(T('Zuerst mit Rechtsklick einen Quellpunkt setzen|First right-click to set a source point')); return; }
        if (!o.aligned || !this.offset) this.offset = { x: this.src.x - Math.floor(p.x), y: this.src.y - Math.floor(p.y) };
      }
      doc.begin(T(TOOL_INFO[id][0]));
      const P = brushParams(o);
      if (id === 'retouch') { P.mode = o.mode; this.stroke = new RetouchStroke(doc, P); }
      else {
        P.kind = id === 'airbrush' ? 'air' : id === 'clone' ? 'clone' : id === 'replacer' ? 'replace' : 'paint';
        P.color = id === 'eraser' ? toolColor(btn === 2 ? 0 : 2) : toolColor(btn);
        if (id === 'airbrush') P.rate = 0.12;
        if (id === 'clone') { P.ox = this.offset.x; P.oy = this.offset.y; }
        if (id === 'replacer') { P.color = maskify(btn === 2 ? app.bg : app.fg); P.match = matchFn('rgb', o.tol, maskify(btn === 2 ? app.fg : app.bg)); }
        this.stroke = new BrushStroke(doc, P);
      }
      this.stroke.start(p.x, p.y); this.flush(doc);
    },
    move(v, e, p) { this.cur = p; if (!this.stroke) return; this.stroke.to(p.x, p.y); this.flush(v.doc); },
    hover(v, e, p) { this.cur = p; if (id === 'clone' && this.src) v.redraw(); },
    up(v) { if (!this.stroke) return; this.stroke.end(); this.stroke = null; v.doc.end(); },
    flush(doc) { const r = this.stroke.flush(); if (r) doc.refresh(r); },
    dbl(v) {
      if (id !== 'replacer') return;
      const doc = v.doc, o = app.opts.replacer, from = maskify(app.bg), to = maskify(app.fg), m = matchFn('rgb', o.tol, from);
      doc.begin(T('Farbe ersetzen|Color Replace'));
      const base = doc.before, d = doc.target.data, wts = doc.weights(), r = doc.effectRect(), W = doc.w, op = o.opacity / 100;
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        const q = y * W + x, i = q * 4; if (!m(base[i], base[i + 1], base[i + 2])) continue;
        const a = op * (wts ? wts[q] / 255 : 1);
        d[i] = base[i] + (to[0] - base[i]) * a; d[i + 1] = base[i + 1] + (to[1] - base[i + 1]) * a; d[i + 2] = base[i + 2] + (to[2] - base[i + 2]) * a;
      }
      doc.refresh(r); doc.end();
    },
    overlay(g, v) {
      if (id !== 'clone' || !this.src || this.src.doc !== v.doc) return;
      let sx = this.src.x + 0.5, sy = this.src.y + 0.5;
      if (this.offset && this.cur && (this.stroke || app.opts.clone.aligned)) { sx = Math.floor(this.cur.x) + this.offset.x + 0.5; sy = Math.floor(this.cur.y) + this.offset.y + 0.5; }
      const k = 6 / v.zoom; g.lineWidth = 1 / v.zoom;
      for (const [col, o] of [['#fff', 1 / v.zoom], ['#000', 0]]) { g.strokeStyle = col; g.beginPath(); g.moveTo(sx - k + o, sy + o); g.lineTo(sx + k + o, sy + o); g.moveTo(sx + o, sy - k + o); g.lineTo(sx + o, sy + k + o); g.stroke(); }
    },
    reset() { if (this.stroke) { this.stroke.end(); this.stroke = null; } },
  };
}
for (const id in TOOLS) TOOLS[id].id = id;
