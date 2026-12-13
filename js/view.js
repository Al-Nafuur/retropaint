'use strict';
// ---------------------------------------------------------------- Bildfenster (Ansicht eines Dokuments)
const ZOOMS = [1 / 24, 1 / 20, 1 / 16, 1 / 12, 1 / 10, 1 / 8, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];
const zoomLabel = z => z >= 1 ? `${Math.round(z)}:1` : `1:${Math.round(1 / z)}`;
let ANTS_PHASE = 0;
// Fensterhintergrund außerhalb des Bildes: schwarz-weißes Schachbrett wie im Original
let _checker = null;
function checkerPattern(g) {
  if (!_checker) { const c = newCanvas(4, 4), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); x.fillStyle = '#000'; x.fillRect(0, 0, 2, 2); x.fillRect(2, 2, 2, 2); _checker = c; }
  return g.createPattern(_checker, 'repeat');
}
// Transparente Pixel: grau-weißes Schachbrett (8 Pixel), damit es sich vom Fensterhintergrund abhebt
let _transChecker = null;
function transPattern(g) {
  if (!_transChecker) { const c = newCanvas(16, 16), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#c0c0c0'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); _transChecker = c; }
  return g.createPattern(_transChecker, 'repeat');
}

class ImageView {
  constructor(doc, o = {}) {
    this.doc = doc; this.zoom = o.zoom || 1; doc.views.push(this);
    const ws = app.ws;
    this.win = new Win({ parent: ws, title: '', icon: null, x: o.x || 0, y: o.y || 0, w: 300, h: 200, minW: 100, minH: 60, bodyClass: 'imgbody',
      onClose: () => app.closeView(this), onActivate: () => app.activateView(this), onResize: () => this.redraw(), onState: () => { this.redraw(); app.updateUI(); } });
    this.scroller = h('div', { class: 'scroller' });
    this.sizer = h('div', { class: 'sizer' });
    this.canvas = h('canvas', { class: 'viewcanvas' });
    this.scroller.append(this.sizer); this.win.body.append(this.canvas, this.scroller);
    this.g = this.canvas.getContext('2d');
    this.scroller.addEventListener('scroll', () => this.redraw());
    new ResizeObserver(() => this.redraw()).observe(this.scroller);
    this.bindPointer();
    this.layout(); this.updateTitle();
  }
  updateTitle() {
    const d = this.doc, n = d.views.length > 1 ? ':' + (d.views.indexOf(this) + 1) : '';
    this.win.setTitle(`${d.name}${n}${d.dirty ? '*' : ''} [${zoomLabel(this.zoom)}]${d.maskEdit ? ' – ' + T('MASKE|MASK') : ''}`);
  }
  layout() { this.sizer.style.width = Math.ceil(this.doc.w * this.zoom) + 'px'; this.sizer.style.height = Math.ceil(this.doc.h * this.zoom) + 'px'; this.updateTitle(); this.redraw(); }
  redraw() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }
  fitWindow(maxW, maxH) {
    const ws = app.ws, r = this.win.rect();
    if (this.win.max) this.win.toggleMax();
    if (this.win.min) this.win.restore();
    const r2 = this.win.rect();
    const fw = r2.w - this.scroller.offsetWidth, fh = r2.h - this.scroller.offsetHeight; // Rahmen ohne Bildlaufleisten
    const iw = Math.ceil(this.doc.w * this.zoom), ih = Math.ceil(this.doc.h * this.zoom);
    maxW = maxW || ws.clientWidth - r.x; maxH = maxH || ws.clientHeight - r.y;
    let w = Math.min(iw + fw, maxW), hh = Math.min(ih + fh, maxH);
    if (w < iw + fw) hh = Math.min(hh + 16, maxH); if (hh < ih + fh) w = Math.min(w + 16, maxW);
    this.win.setRect(r.x, r.y, Math.max(140, w), Math.max(70, hh));
  }
  draw() {
    const c = this.canvas, g = this.g, sc = this.scroller, cw = sc.clientWidth, ch = sc.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!cw || !ch) return;
    if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); c.style.width = cw + 'px'; c.style.height = ch + 'px'; }
    const d = this.doc, z = this.zoom, sl = sc.scrollLeft, st = sc.scrollTop;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = checkerPattern(g); g.fillRect(0, 0, cw, ch);
    const ix0 = Math.max(0, Math.floor(sl / z)), iy0 = Math.max(0, Math.floor(st / z));
    const ix1 = Math.min(d.w, Math.ceil((sl + cw) / z)), iy1 = Math.min(d.h, Math.ceil((st + ch) / z));
    g.imageSmoothingEnabled = z < 1; g.imageSmoothingQuality = 'medium';
    if (ix1 > ix0 && iy1 > iy0) {
      const dx = ix0 * z - sl, dy = iy0 * z - st, dw = (ix1 - ix0) * z, dh = (iy1 - iy0) * z;
      if (d.showTrans) { g.fillStyle = transPattern(g); g.fillRect(dx, dy, dw, dh); }
      g.drawImage(d.canvas, ix0, iy0, ix1 - ix0, iy1 - iy0, dx, dy, dw, dh);
      if (d.mask && d.maskView && !d.maskEdit) g.drawImage(d.maskOverlay(), ix0, iy0, ix1 - ix0, iy1 - iy0, dx, dy, dw, dh);
    }
    const f = d.floating;
    if (f) { if (!f.cv) f.cv = canvasFromImageData(f.img); g.drawImage(f.cv, f.x * z - sl, f.y * z - st, f.img.width * z, f.img.height * z); }
    if (app.prefs.grid && z >= 4) this.drawGrid(g, ix0, iy0, ix1, iy1, z, sl, st);
    const tool = app.tool;
    if (tool && tool.overlay && app.view === this) {
      g.save(); g.setTransform(dpr * z, 0, 0, dpr * z, -sl * dpr, -st * dpr);
      try { tool.overlay(g, this); } catch (e) { console.error(e); }
      g.restore();
    }
    if (d.sel) {
      const s = d.sel;
      g.save(); g.setTransform(dpr * z, 0, 0, dpr * z, (s.x * z - sl + 0.5) * dpr, (s.y * z - st + 0.5) * dpr);
      g.lineWidth = 1 / z; g.strokeStyle = '#fff'; g.setLineDash([]); g.stroke(s.path());
      g.strokeStyle = '#000'; g.setLineDash([4 / z, 4 / z]); g.lineDashOffset = -ANTS_PHASE / z; g.stroke(s.path());
      g.restore();
    }
  }
  drawGrid(g, ix0, iy0, ix1, iy1, z, sl, st) {
    g.save(); g.strokeStyle = 'rgba(128,128,128,.55)'; g.lineWidth = 1; g.beginPath();
    for (let x = ix0; x <= ix1; x++) { const sx = Math.round(x * z - sl) + 0.5; g.moveTo(sx, iy0 * z - st); g.lineTo(sx, iy1 * z - st); }
    for (let y = iy0; y <= iy1; y++) { const sy = Math.round(y * z - st) + 0.5; g.moveTo(ix0 * z - sl, sy); g.lineTo(ix1 * z - sl, sy); }
    g.stroke(); g.restore();
  }
  toImg(e) {
    const r = this.scroller.getBoundingClientRect();
    return { x: (e.clientX - r.left + this.scroller.scrollLeft) / this.zoom, y: (e.clientY - r.top + this.scroller.scrollTop) / this.zoom };
  }
  setZoom(z, anchor) {
    z = clamp(z, ZOOMS[0], ZOOMS[ZOOMS.length - 1]); if (z === this.zoom) return;
    const sc = this.scroller, cw = sc.clientWidth, ch = sc.clientHeight;
    const a = anchor || { x: (sc.scrollLeft + cw / 2) / this.zoom, y: (sc.scrollTop + ch / 2) / this.zoom };
    const sx = anchor ? a.x * this.zoom - sc.scrollLeft : cw / 2, sy = anchor ? a.y * this.zoom - sc.scrollTop : ch / 2;
    this.zoom = z; this.layout();
    // Wie PSP: rechter und unterer Fensterrand folgen der Bildgröße, höchstens bis zum Rand des Arbeitsbereichs.
    // Die linke obere Ecke bleibt stehen, daher behält der Punkt unter der Lupe danach seine Lage im Fenster.
    if (app.prefs.autoFit && !this.win.max) this.fitWindow();
    sc.scrollLeft = a.x * z - sx; sc.scrollTop = a.y * z - sy;
    app.updateUI();
  }
  zoomStep(dir, anchor) {
    let i = ZOOMS.findIndex(z => z >= this.zoom - 1e-9); if (i < 0) i = ZOOMS.length - 1;
    if (dir > 0 && ZOOMS[i] > this.zoom + 1e-9) i--;
    this.setZoom(ZOOMS[clamp(i + dir, 0, ZOOMS.length - 1)], anchor);
  }
  bindPointer() {
    const sc = this.scroller; let active = null, panning = null;
    sc.addEventListener('contextmenu', e => e.preventDefault());
    sc.addEventListener('pointerdown', e => {
      const r = sc.getBoundingClientRect();
      if (e.clientX - r.left >= sc.clientWidth || e.clientY - r.top >= sc.clientHeight) return; // Bildlaufleiste
      e.preventDefault(); WM.activate(this.win); app.menu.closeAll();
      if (active || panning) return;
      if (e.button === 1 || (e.button === 0 && app.spaceDown)) {
        panning = { x: e.clientX, y: e.clientY, sl: sc.scrollLeft, st: sc.scrollTop }; sc.setPointerCapture(e.pointerId); sc.style.cursor = 'grabbing'; return;
      }
      if (e.button !== 0 && e.button !== 2) return;
      sc.setPointerCapture(e.pointerId);
      active = { btn: e.button }; app.toolEvent('down', this, e, this.toImg(e), e.button);
    });
    sc.addEventListener('pointermove', e => {
      const p = this.toImg(e);
      if (panning) { sc.scrollLeft = panning.sl - (e.clientX - panning.x); sc.scrollTop = panning.st - (e.clientY - panning.y); return; }
      app.pointerInfo(this, p);
      if (active) {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ev of (evs.length ? evs : [e])) app.toolEvent('move', this, ev, this.toImg(ev), active.btn);
      } else { app.toolEvent('hover', this, e, p, -1); sc.style.cursor = app.cursorFor(this, p); }
    });
    const up = e => {
      if (panning) { panning = null; sc.style.cursor = app.cursorFor(this, this.toImg(e)); return; }
      if (!active) return; const b = active.btn; active = null;
      app.toolEvent('up', this, e, this.toImg(e), b);
    };
    sc.addEventListener('pointerup', up); sc.addEventListener('pointercancel', up);
    sc.addEventListener('lostpointercapture', e => { if (active) up(e); });
    sc.addEventListener('dblclick', e => app.toolEvent('dbl', this, e, this.toImg(e), 0));
    sc.addEventListener('pointerleave', () => app.pointerInfo(this, null));
    sc.addEventListener('wheel', e => {
      if (e.ctrlKey) { e.preventDefault(); this.zoomStep(e.deltaY < 0 ? 1 : -1, this.toImg(e)); }
    }, { passive: false });
  }
}
