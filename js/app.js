'use strict';
// ---------------------------------------------------------------- Anwendung
const APP_VERSION = '1.3'; // Versionsnummer (About-Dialog); Änderungen stehen in CHANGELOG.md
const PREF_DEFAULTS = {
  undoLevels: 30, undoMB: 768, jpegQ: 90, askJpeg: true, recentCount: 4, tooltips: true, autoFit: true, precise: false, grid: true, confirmClose: true, autoProof: true,
  show: { toolbar: true, tools: true, colors: true, controls: true, histogram: false, status: true },
  capture: { kind: 'screen', delay: 0, cursor: false, minimize: false }, newImg: null, rotate: null, scan: null, page: null,
  dock: { rows: [['toolbar', 'tools', 'controls']], float: {} },
};
const D = () => app.doc;

const app = {
  views: [], view: null, fg: [0, 0, 0], bg: [255, 255, 255], toolId: 'zoom', opts: {}, prefs: {}, clip: null, clipNewer: false,
  lastFx: null, fxParams: {}, lastBrowse: {}, spaceDown: false, allowUnload: false, ctrlTab: 'tip', recent: [],
  get doc() { return this.view ? this.view.doc : null; },
  get tool() { return TOOLS[this.toolId]; },
  docs() { const s = new Set(); for (const v of this.views) s.add(v.doc); return [...s]; },

  // ------------------------------------------------ Start
  init() {
    this.loadPrefs();
    this.ws = document.getElementById('workspace');
    Tip.init();
    this.menu = new MenuSystem(document.getElementById('menubar'), MENUS, { enabled: it => this.itemEnabled(it), checked: it => this.itemChecked(it), run: it => this.runItem(it), visible: m => !m.doc || !!this.doc });
    this.buildDock();
    this.buildToolbar(); this.buildToolPalette();
    this.colors = new ColorPalette(document.getElementById('colorpalette'));
    this.buildStatus(); this.buildControls(); this.buildHistogram();
    this.setTool(this.toolId); this.applyPrefs();
    this.bindKeys(); this.bindDrop(); this.bindClipboard();
    bus.on('title', d => { d.views.forEach(v => v.updateTitle()); this.updateUI(); });
    bus.on('undo', () => this.updateUI());
    bus.on('docpix', d => { if (d === this.doc) this.scheduleHist(); });
    setInterval(() => { ANTS_PHASE = (ANTS_PHASE + 1) % 8; for (const v of this.views) if (v.doc.sel && !v.win.min) v.redraw(); }, 120);
    addEventListener('resize', () => { for (const w of WM.list) if (w.max) w.fitParent(); });
    addEventListener('beforeunload', e => { if (!this.allowUnload && this.docs().some(d => d.dirty)) { e.preventDefault(); e.returnValue = ''; } });
    this.registerSW(); this.launchQueue(); this.bindInstall(); loadRecent();
    this.hint(''); this.updateUI(); this.openFromParams();
    if (/[?&]selftest/.test(location.search)) setTimeout(() => selfTest(), 300);
  },
  loadPrefs() {
    let p = {}, o = {};
    try { p = JSON.parse(localStorage.getItem('rp.prefs') || '{}'); o = JSON.parse(localStorage.getItem('rp.opts') || '{}'); } catch (e) {}
    this.prefs = { ...PREF_DEFAULTS, ...p, show: { ...PREF_DEFAULTS.show, ...(p.show || {}) }, capture: { ...PREF_DEFAULTS.capture, ...(p.capture || {}) } };
    this.prefs.dock = p.dock && p.dock.rows ? p.dock : JSON.parse(JSON.stringify(PREF_DEFAULTS.dock));
    // Einstellungen von vor 1.2.2: Fenster beim Zoomen anpassen ist jetzt Standard (wie in PSP 4.12)
    if (p.autoFit === false && !(p.v >= 2)) this.prefs.autoFit = true;
    this.prefs.v = 2;
    for (const k in TOOL_DEFAULTS) this.opts[k] = { ...TOOL_DEFAULTS[k], ...((o.tools || {})[k] || {}) };
    if (o.fg) this.fg = o.fg; if (o.bg) this.bg = o.bg; if (o.tool && TOOLS[o.tool]) this.toolId = o.tool;
    if (o.fxParams) this.fxParams = o.fxParams;
  },
  savePrefs() { clearTimeout(this._sp); this._sp = setTimeout(() => { try { localStorage.setItem('rp.prefs', JSON.stringify(this.prefs)); } catch (e) {} }, 200); },
  saveOpts() { clearTimeout(this._so); this._so = setTimeout(() => { try { localStorage.setItem('rp.opts', JSON.stringify({ tools: this.opts, fg: this.fg, bg: this.bg, tool: this.toolId, fxParams: this.fxParams })); } catch (e) {} }, 300); },
  applyPrefs() {
    const s = this.prefs.show, show = (el, v) => { document.getElementById(el).style.display = v ? '' : 'none'; };
    show('colorpalette', s.colors); show('statusbar', s.status); this.dock.render();
    this.histWin.show(s.histogram);
    if (s.histogram) this.scheduleHist();
    for (const v of this.views) { v.redraw(); v.scroller.style.cursor = this.cursorFor(v, null); }
    for (const w of WM.list) if (w.max) w.fitParent();
    this.updateUI();
  },
  // Dateien aus der Adresse öffnen (Starter-Skript: index.html?open=file:///pfad/bild.png)
  async openFromParams() {
    for (const u of new URLSearchParams(location.search).getAll('open')) {
      try {
        const blob = await new Promise((res, rej) => {
          const x = new XMLHttpRequest(); x.open('GET', u); x.responseType = 'blob';
          x.onload = () => (x.status === 200 || x.status === 0) && x.response && x.response.size ? res(x.response) : rej(new Error('HTTP ' + x.status));
          x.onerror = () => rej(new Error(T('Zugriff verweigert|Access denied'))); x.send();
        });
        const name = decodeURIComponent(u.split('/').pop());
        await openFile(new File([blob], name, { type: blob.type, lastModified: Date.now() }), null);
      } catch (e) { msgbox(T('Die Datei konnte nicht geöffnet werden:|Could not open the file:') + '\n' + decodeURIComponent(u) + '\n\n' + e.message, { icon: 'error' }); }
    }
  },
  registerSW() { if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e)); },
  // ------------------------------------------------ Als App installieren (PWA)
  // Chrome/Edge melden über „beforeinstallprompt“, dass sie installieren können; dann erscheint der Knopf in der Symbolleiste
  bindInstall() {
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); this.installPrompt = e; this.updateUI(); });
    addEventListener('appinstalled', () => { this.installPrompt = null; this.updateUI(); this.hint(T('RetroPaint wurde als App installiert.|RetroPaint has been installed as an app.')); });
  },
  isInstalledApp() {
    return ['standalone', 'window-controls-overlay', 'minimal-ui', 'fullscreen'].some(m => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
  },
  async install() {
    const p = this.installPrompt;
    if (p) { this.installPrompt = null; this.updateUI(); p.prompt(); await p.userChoice.catch(() => null); return; }
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    let text;
    if (this.isInstalledApp()) text = T('RetroPaint läuft bereits als installierte App.|RetroPaint is already running as an installed app.');
    else if (!/^https?:$/.test(location.protocol)) text = T('Installieren geht nur, wenn RetroPaint über eine Webadresse geöffnet wurde (https://…, z. B. GitHub Pages, oder http://localhost mit serve.sh).\n\nAls lokale Datei funktioniert RetroPaint vollständig, lässt sich aber nicht installieren.|Installing only works when RetroPaint was opened from a web address (https://…, e.g. GitHub Pages, or http://localhost via serve.sh).\n\nOpened as a local file RetroPaint works fully, but cannot be installed.');
    else if (ios) text = T('Tippen Sie auf „Teilen“ und dann auf „Zum Home-Bildschirm“.|Tap “Share”, then “Add to Home Screen”.');
    else if (/Firefox\//.test(ua) && /Android/.test(ua)) text = T('Öffnen Sie das Firefox-Menü (⋮) und wählen Sie „Installieren“ bzw. „Zum Startbildschirm hinzufügen“.|Open the Firefox menu (⋮) and choose “Install” or “Add to Home screen”.');
    else if (/Firefox\//.test(ua)) text = T('Firefox kann Web-Apps auf dem Desktop (Linux, macOS) nicht installieren.\n\nÖffnen Sie diese Seite in Chrome, Chromium, Edge oder Brave und wählen Sie dort File > Install RetroPaint.\n\nIn Firefox funktioniert RetroPaint trotzdem vollständig im Tab, nach dem ersten Laden auch offline.|Firefox cannot install web apps on the desktop (Linux, macOS).\n\nOpen this page in Chrome, Chromium, Edge or Brave and choose File > Install RetroPaint there.\n\nIn Firefox, RetroPaint still works fully in the tab, and offline after the first visit.');
    else if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) text = T('Wählen Sie in Safari „Ablage > Zum Dock hinzufügen“.|In Safari, choose “File > Add to Dock”.');
    else text = T('Der Browser bietet die Installation gerade nicht an. Meist ist RetroPaint schon installiert (im Anwendungsmenü nachsehen), oder das Angebot wurde vor Kurzem abgelehnt.\n\nSie können auch über das Installieren-Symbol rechts in der Adressleiste installieren, oder über das Browser-Menü (⋮) > „Streamen, speichern und teilen“ > „Seite als App installieren…“.|The browser is not offering installation right now. Usually RetroPaint is already installed (check your application menu), or the offer was declined recently.\n\nYou can also use the install icon at the right end of the address bar, or the browser menu (⋮) > “Cast, save and share” > “Install page as app…”.');
    await msgbox(text, { title: T('RetroPaint installieren|Install RetroPaint') });
  },
  launchQueue() { if ('launchQueue' in window) window.launchQueue.setConsumer(async p => { for (const fh of p.files || []) await openFile(await fh.getFile(), fh); }); },

  // ------------------------------------------------ Oberfläche
  // Symbolleiste, Werkzeugpalette und Steuerpalette liegen in einem Andockbereich und lassen sich frei anordnen
  buildDock() {
    const bar = (id, key, title) => ({ title, content: h('div', { id, class: 'barbody' }), visible: () => !!this.prefs.show[key],
      hide: () => { this.prefs.show[key] = false; this.savePrefs(); this.applyPrefs(); } });
    this.dock = new DockArea(document.getElementById('dock'), {
      toolbar: bar('toolbar', 'toolbar', 'Symbolleiste|Toolbar'), tools: bar('toolpalette', 'tools', 'Werkzeugpalette|Tool Palette'), controls: bar('controlbar', 'controls', 'Steuerpalette|Control Palette'),
    }, this.prefs.dock, { save: l => { this.prefs.dock = l; this.savePrefs(); }, layout: () => { for (const w of WM.list) if (w.max) w.fitParent(); } });
    this.dock.render();
    new ResizeObserver(() => { for (const w of WM.list) if (w.max) w.fitParent(); }).observe(document.getElementById('dock'));
  },
  buildToolbar() {
    const tb = document.getElementById('toolbar'); this.tbBtns = [];
    for (const group of TOOLBAR) {
      const g = h('div', { class: 'tb-group' });
      for (const [icon, cmd, tipOverride] of group) {
        const label = tipOverride ? T(tipOverride) : stripAcc(CMD_LABEL[cmd] || cmd).replace('...', '');
        const b = h('button', { class: 'tb-btn', html: iconSVG(icon), 'data-tip': label, 'data-hint': label });
        b.addEventListener('click', () => { const item = { cmd }; if (this.itemEnabled(item)) this.runItem(item); });
        g.append(b); this.tbBtns.push({ b, cmd });
      }
      tb.append(g);
    }
  },
  buildToolPalette() {
    const tp = document.getElementById('toolpalette'), g = h('div', { class: 'tb-group' }); this.toolBtns = {};
    for (const id of TOOL_ORDER) {
      const b = h('button', { class: 'tool-btn', html: iconSVG(id), 'data-tip': T(TOOL_INFO[id][0]), 'data-hint': T(TOOL_INFO[id][1]) });
      b.addEventListener('click', () => this.setTool(id));
      b.addEventListener('dblclick', () => { this.prefs.show.controls = true; this.savePrefs(); this.applyPrefs(); });
      g.append(b); this.toolBtns[id] = b;
    }
    tp.append(g);
  },
  buildStatus() {
    const sb = document.getElementById('statusbar');
    this.sbHint = h('div', { class: 'sb-cell grow' }); this.sbPos = h('div', { class: 'sb-cell', style: { width: '92px' } });
    this.sbInfo = h('div', { class: 'sb-cell', style: { width: '120px' } }); this.sbImg = h('div', { class: 'sb-cell', style: { width: '190px' } });
    this.sbMem = h('div', { class: 'sb-cell', style: { width: '120px' } });
    sb.append(this.sbHint, this.sbPos, this.sbInfo, this.sbImg, this.sbMem);
  },
  buildControls() {
    this.ctrlBar = document.getElementById('controlbar');
    // Fenstersteuerung eines maximierten Bildfensters in der Menüleiste (wie Windows-MDI)
    const mb = document.getElementById('menubar');
    const mk = (glyph, fn, tip) => { const b = h('button', { class: 'tbtn raised', html: glyph, 'data-tip': tip }); b.addEventListener('click', fn); return b; };
    this.mdiIcon = h('div', { class: 'mdi-icon', html: '<svg width="16" height="16" viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" fill="#fff" stroke="#000"/><rect x="2" y="3" width="12" height="2" fill="#000080"/><path d="M4 11l3-3 2 2 3-4" stroke="#008000" fill="none"/></svg>' });
    this.mdiIcon.addEventListener('dblclick', () => this.view && this.view.win.close());
    this.mdiBtns = h('div', { class: 'mdi-btns' },
      mk('<svg width="8" height="7"><rect x="1" y="5" width="6" height="2"/></svg>', () => this.view && this.view.win.minimize(), T('Minimieren|Minimize')),
      mk('<svg width="9" height="9"><path d="M2 0h7v7H7V2H2z M0 3h6v6H0z M1 5v3h4V5z" fill-rule="evenodd"/></svg>', () => this.view && this.view.win.toggleMax(), T('Wiederherstellen|Restore')),
      mk('<svg width="8" height="7"><path d="M0 0l8 7M8 0L0 7" stroke="#000" stroke-width="1.6"/></svg>', () => this.view && this.view.win.close(), T('Schließen|Close')));
    this.menu.lead.append(this.mdiIcon); mb.append(this.mdiBtns);
  },
  buildHistogram() {
    this.histWin = new Win({ palette: true, parent: document.body, title: T('Histogramm|Histogram'), x: innerWidth - 470, y: 170, w: 320, h: 220, resizable: false,
      onClose: () => { this.prefs.show.histogram = false; this.savePrefs(); this.histWin.show(false); this.updateUI(); return false; } });
    this.histWin.el.style.height = 'auto'; this.histWin.el.style.width = 'auto';
    this.histCv = h('canvas', { class: 'hist', width: 290, height: 150 });
    this.histOpt = { r: true, g: true, b: true, l: true };
    const chk = (k, l) => fCheck(this.histOpt, k, l, () => this.drawHist());
    this.histInfo = h('div', { class: 'histinfo' });
    this.histWin.body.append(this.histInfo, this.histCv, h('div', { class: 'hbox histchk' }, chk('r', '&Rot|&Red'), chk('g', '&Grün|&Green'), chk('b', '&Blau|&Blue'), chk('l', '&Luminanz|&Luminance')));
  },
  // Steuerpalette: angedockte Leiste, Beschriftung jeweils über dem Feld
  renderControls() {
    const bar = this.ctrlBar, id = this.toolId, o = this.opts[id], save = () => this.saveOpts();
    this._ctrlNoAA = !!(this.doc && this.doc.noAA);
    bar.innerHTML = ''; this.zoomSel = null;
    const panel = h('div', { class: 'ctrlpanel' });
    const cap = l => T(l).replace(/:\s*$/, '');
    const add = (label, control) => panel.append(h('div', { class: 'copt' }, h('div', { class: 'ccap', html: label ? accHTML(cap(label)) : '&nbsp;' }), control));
    const num = (k, l, min, max, cb) => add(l, fNum(o, k, null, min, max, { onchange: cb || save, width: 34 }));
    const sel = (k, l, opts, cb) => add(l, fSelect(o, k, null, opts, cb || save).select);
    if (id === 'zoom') {
      const s = h('select', { class: 'inp sunken zoomsel' });
      for (const z of [...ZOOMS].reverse()) s.append(h('option', { value: z }, zoomLabel(z)));
      s.addEventListener('change', () => { if (this.view) this.view.setZoom(+s.value); });
      this.zoomSel = s; add('Zoom|Zoom', s); this.syncZoomSel();
    }
    if (TOOL_UI[id]) {
      const dyn = TOOL_UI[id].some(s => s.show);
      for (const s of TOOL_UI[id]) {
        if (s.show && !s.show(o)) continue;
        if (s.t === 'pattern') sel(s.k, s.l, [[0, '(aktuelles Bild)|(current image)'], ...this.docs().map(d => [d.id, d.name])]);
        else if (s.t === 'select') sel(s.k, s.l, s.o, () => { save(); if (dyn) this.renderControls(); });
        else if (s.t === 'check') {
          const f = fCheck(o, s.k, s.l, save);
          // Glätten gibt es in Palettenbildern nicht (wie in PSP); die Einstellung selbst bleibt erhalten
          if (s.k === 'aa' && this.doc && this.doc.noAA) { f.input.checked = false; f.input.disabled = true; f.classList.add('dis'); f.dataset.tip = T('Nur bei Graustufenbildern und 16 Millionen Farben|Only for greyscale and 16 million color images'); }
          add('', f);
        }
        else num(s.k, s.l, s.min, s.max);
      }
    }
    if (TOOLS[id].brush) {
      const pv = h('canvas', { class: 'sunken tipprev', width: 30, height: 30, 'data-tip': T('Pinselspitze|Brush tip') });
      const drawT = () => {
        const t = makeTip(o.shape, o.size, o.hardness), g = pv.getContext('2d'), img = g.createImageData(30, 30), sc = Math.max(1, t.s / 28);
        for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
          const tx = Math.floor((x - 15) * sc + t.s / 2), ty = Math.floor((y - 15) * sc + t.s / 2);
          const v = tx >= 0 && ty >= 0 && tx < t.s && ty < t.s ? t.a[ty * t.s + tx] * o.opacity / 100 : 0;
          img.data.set([255 - v * 255, 255 - v * 255, 255 - v * 255, 255], (y * 30 + x) * 4);
        }
        g.putImageData(img, 0, 0);
      };
      const ch = () => { save(); drawT(); };
      sel('shape', '&Form|&Shape', BRUSH_SHAPES, ch);
      num('size', '&Größe|Si&ze', 1, 200, ch); num('opacity', '&Deckfähigkeit|&Opacity', 1, 100, ch);
      num('hardness', '&Härte|&Hardness', 0, 100, ch); num('density', 'D&ichte|D&ensity', 1, 100, ch); num('step', 'S&chritt|St&ep', 1, 100, ch);
      sel('paper', '&Papiertextur|&Paper Texture', PAPERS);
      add('', pv); drawT();
    }
    if (panel.children.length) bar.append(panel);
  },
  syncZoomSel() { if (this.zoomSel) { this.zoomSel.disabled = !this.view; this.zoomSel.value = String(this.view ? this.view.zoom : 1); } },
  setTool(id) {
    const old = this.tool; if (old && old.reset && id !== this.toolId) old.reset();
    this.toolId = id;
    for (const k in this.toolBtns) this.toolBtns[k].classList.toggle('active', k === id);
    this.renderControls(); this.hint(T(TOOL_INFO[id][1]));
    for (const v of this.views) { v.scroller.style.cursor = this.cursorFor(v, null); v.redraw(); }
    this.saveOpts();
  },
  cursorFor(v, p) {
    const t = this.tool;
    if (p && t.cursor) { const c = t.cursor(v, p); if (c) return c; }
    if (this.toolId === 'mover') return 'move';
    if (this.prefs.precise) return 'crosshair';
    return toolCursor(this.toolId);
  },
  toolEvent(type, v, e, p, btn) {
    if (v !== this.view) this.activateView(v);
    const t = this.tool, f = t[type]; if (!f) return;
    try { f.call(t, v, e, p, btn); }
    catch (err) { console.error(err); if (v.doc._tx) v.doc.cancel(); msgbox(T('Fehler: |Error: ') + err.message, { icon: 'error' }); }
    if (type === 'up' || type === 'down') this.updateUI();
  },
  pointerInfo(v, p) {
    if (!p) { this.sbPos.textContent = ''; this.colors.showColor(null); return; }
    const x = Math.floor(p.x), y = Math.floor(p.y);
    this.sbPos.textContent = x >= 0 && y >= 0 && x < v.doc.w && y < v.doc.h ? `(${x}, ${y})` : '';
    this.colors.showColor(v.doc.pixel(x, y));
  },
  hint(t) { if (this.sbHint) this.sbHint.textContent = t || T('Drücken Sie F1, um Hilfe zu erhalten.|For Help, press F1'); },
  status2(t) { if (this.sbInfo) this.sbInfo.textContent = t || ''; },
  updateStatus() {
    const d = this.doc;
    this.sbImg.textContent = d ? `${d.w} x ${d.h} x ${d.depthLabel()}` : '';
    this.sbMem.textContent = d ? T('Bild: |Image: ') + fmtBytes(d.bytes) : '';
    this.status2(d && d.sel ? `${T('Auswahl|Sel.')}: ${d.sel.w} x ${d.sel.h}` : '');
  },
  updateTitle() {
    const v = this.view, max = v && v.win.max && !v.win.min;
    document.title = max ? `RetroPaint - [${v.win.ttl.textContent}]` : 'RetroPaint';
    this.mdiIcon.style.display = this.mdiBtns.style.display = max ? '' : 'none';
  },
  updateUI() {
    if (!this.tbBtns) return;
    if (this.ctrlBar && this._ctrlNoAA !== !!(this.doc && this.doc.noAA) && TOOL_UI[this.toolId] && TOOL_UI[this.toolId].some(s => s.k === 'aa')) this.renderControls();
    for (const { b, cmd } of this.tbBtns) { const it = { cmd }; b.classList.toggle('dis', !this.itemEnabled(it)); b.classList.toggle('down', !!this.itemChecked(it)); }
    this.tbBtns.filter(x => x.cmd === 'install').forEach(x => { x.b.parentNode.hidden = !this.installPrompt; });
    this.menu.refreshBar(); this.updateTitle(); this.updateStatus(); this.colors.update(); this.syncZoomSel();
  },

  // ------------------------------------------------ Fenster/Dokumente
  addDoc(doc) {
    const ws = this.ws, n = this.views.length % 8, x = n * 22, y = n * 22;
    let z = 1; const maxW = ws.clientWidth - x - 24, maxH = ws.clientHeight - y - 44;
    while (z > ZOOMS[0] && (doc.w * z > maxW || doc.h * z > maxH)) z = ZOOMS[ZOOMS.indexOf(z) - 1];
    const v = new ImageView(doc, { zoom: z, x, y });
    this.views.push(v); v.fitWindow(); v.ready = true; WM.activate(v.win); this.activateView(v);
    if (this.toolId === 'fill' || this.toolId === 'crop') this.renderControls();
    return v;
  },
  activateView(v) {
    if (v && !v.ready) return;
    const prev = this.view; this.view = v;
    if (prev !== v && this.tool.reset && prev && v && prev.doc !== v.doc) this.tool.reset();
    if (prev && v && prev !== v && prev.win.max && !v.win.max && this.views.includes(prev)) { prev.win.toggleMax(); v.win.toggleMax(); }
    if (prev) prev.redraw(); if (v) v.redraw();
    this.updateUI(); this.scheduleHist();
  },
  closeView(v, force) {
    const doc = v.doc;
    if (!force && doc.views.length === 1 && doc.dirty && this.prefs.confirmClose) {
      (async () => {
        const r = await msgbox(T(`Änderungen an „${doc.name}“ speichern?|Save changes to “${doc.name}”?`), { icon: 'question', buttons: ['yes', 'no', 'cancel'] });
        if (r === 'cancel') return;
        if (r === 'yes' && !await saveDoc(doc)) return;
        this.removeView(v); v.win.close(true);
      })();
      return false;
    }
    this.removeView(v); return true;
  },
  removeView(v) {
    const doc = v.doc; doc.views = doc.views.filter(x => x !== v); this.views = this.views.filter(x => x !== v);
    doc.views.forEach(x => x.updateTitle());
    if (TOOLS.clone.src && TOOLS.clone.src.doc === doc && !doc.views.length) TOOLS.clone.src = null;
    if (this.view === v) { this.view = null; if (this.tool.reset) this.tool.reset(); }
    this.updateUI();
  },
  fitAfterResize(doc) { for (const v of doc.views) if (!v.win.max) v.fitWindow(); },
  arrange(kind) {
    const vs = this.views.filter(v => !v.win.min), W = this.ws.clientWidth, H = this.ws.clientHeight;
    vs.forEach(v => { if (v.win.max) v.win.toggleMax(); });
    if (kind === 'cascade') vs.forEach((v, i) => { v.win.setRect(i * 22, i * 22, Math.max(200, W * 0.6), Math.max(150, H * 0.6)); WM.activate(v.win); });
    else if (kind === 'tileh' || kind === 'tilev') {
      const n = vs.length; if (!n) return;
      const cols = kind === 'tilev' ? Math.ceil(Math.sqrt(n)) : Math.floor(Math.sqrt(n)) || 1, rows = Math.ceil(n / cols);
      vs.forEach((v, i) => { const c = i % cols, r = Math.floor(i / cols); v.win.setRect(c * W / cols, r * H / rows, W / cols, H / rows); });
    } else if (kind === 'icons') { let i = 0; for (const v of this.views) if (v.win.min) { v.win.setRect((i % 6) * 164, H - 24 - Math.floor(i / 6) * 24, 160, 24); i++; } }
    if (this.view) WM.activate(this.view.win);
  },
  async busy(fn) {
    document.body.classList.add('busy');
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    try { return await fn(); }
    catch (e) { console.error(e); if (this.doc && this.doc._tx) this.doc.cancel(); msgbox(T('Fehler: |Error: ') + e.message, { icon: 'error' }); }
    finally { document.body.classList.remove('busy'); }
  },
  busySync(fn) { try { fn(); } catch (e) { console.error(e); } },
  applyNow(label, fx, pad, keepTrans = true) {
    const d = this.doc; if (!d) return;
    return this.busy(() => { d.begin(label); d.applyEffect(fx, pad, keepTrans); d.end(); this.setLastFx(label, () => this.applyNow(label, fx, pad, keepTrans)); });
  },
  setLastFx(label, run) { this.lastFx = { label, run }; this.saveOpts(); },

  // ------------------------------------------------ Farben
  setFG(c) { this.fg = c.slice(0, 3); this.colors.update(); this.saveOpts(); },
  setBG(c) { this.bg = c.slice(0, 3); this.colors.update(); this.saveOpts(); },
  swapColors() { const f = this.fg; this.fg = this.bg; this.bg = f; this.colors.update(); this.saveOpts(); },

  // ------------------------------------------------ Histogramm
  scheduleHist() { if (!this.prefs.show.histogram) return; clearTimeout(this._ht); this._ht = setTimeout(() => this.drawHist(), 250); },
  drawHist() {
    const g = this.histCv.getContext('2d'), W = this.histCv.width, H = this.histCv.height;
    g.fillStyle = cssVar('--face', '#f0f0f0'); g.fillRect(0, 0, W, H);
    const d = this.doc; if (!d) { this.histInfo.textContent = ''; return; }
    const s = d.target.data, n = s.length / 4, step = Math.max(1, Math.floor(n / 400000)), Hs = [new Float64Array(256), new Float64Array(256), new Float64Array(256), new Float64Array(256)];
    let cnt = 0;
    for (let p = 0; p < n; p += step) { const i = p * 4; Hs[0][s[i]]++; Hs[1][s[i + 1]]++; Hs[2][s[i + 2]]++; Hs[3][Math.round(luma(s[i], s[i + 1], s[i + 2]))]++; cnt++; }
    const show = [this.histOpt.r, this.histOpt.g, this.histOpt.b, this.histOpt.l], cols = ['#ff0000', '#00c000', '#0000ff', '#000000'];
    let mx = 1, mn = Infinity; Hs.forEach((a, k) => { if (show[k]) for (let i = 0; i < 256; i++) { if (a[i] > mx) mx = a[i]; if (a[i] < mn) mn = a[i]; } });
    if (mn === Infinity) mn = 0;
    const x0 = 14, y0 = H - 6, gw = W - x0 - 8, gh = H - 14;
    g.strokeStyle = '#000'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 - 0.5, 4); g.lineTo(x0 - 0.5, y0 + 0.5); g.lineTo(x0 + gw + 2, y0 + 0.5);
    for (let k = 0; k <= 10; k++) { const yy = Math.round(y0 - k * gh / 10) + 0.5; g.moveTo(x0 - (k % 5 ? 3 : 6), yy); g.lineTo(x0, yy); }
    g.stroke();
    Hs.forEach((a, k) => {
      if (!show[k]) return; g.strokeStyle = cols[k]; g.beginPath();
      for (let i = 0; i < 256; i++) { const x = x0 + 1 + i * gw / 255, y = y0 - a[i] / mx * gh; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    });
    let sum = 0; for (let i = 0; i < 256; i++) sum += Hs[3][i] * i;
    const f = v => Math.round(v * step);
    this.histInfo.textContent = `${T('Max.|Max')}: ${f(mx)} (${Math.round(mx / cnt * 100)}%)    ${T('Min.|Min')}: ${f(mn)}    ${T('Mittel|Avg')}: ${cnt ? Math.round(sum / cnt) : 0}`;
  },

  // ------------------------------------------------ Zwischenablage
  selImage(d) {
    if (d.floating) return cloneImageData(d.floating.img);
    if (!d.sel) return d.composite();
    const s = d.sel, r = s.clipRect(d.w, d.h); if (!r) return null;
    const out = new ImageData(r.w, r.h), src = d.target.data, o = out.data;
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const i = ((r.y + y) * d.w + r.x + x) * 4, q = (y * r.w + x) * 4;
      o[q] = src[i]; o[q + 1] = src[i + 1]; o[q + 2] = src[i + 2]; o[q + 3] = s.mask[(r.y + y - s.y) * s.w + r.x + x - s.x];
    }
    return out;
  },
  async copy(cut) {
    const d = this.doc; if (!d) return;
    let img = this.selImage(d); if (!img) return;
    if (d.trans && !d.maskEdit) img = keyToAlpha(img, d.trans);
    this.clip = img; this.clipNewer = true;
    if (cut) {
      d.begin(T('Ausschneiden|Cut'), true);
      if (d.floating) { d.floating = null; d.sel = null; d.redraw(); }
      else if (d.sel) { const c = d.maskEdit ? grayOf(this.bg) : this.bg; d.applyEffect(s => { const o = new ImageData(s.width, s.height); fillRGBA(o.data, c); return o; }, 0, false); d.sel = null; }
      d.end(); d.redraw();
    }
    try {
      const blob = await imageDataToBlob(img, 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.clipNewer = false;
    } catch (e) { console.warn('Zwischenablage', e); }
    this.updateUI();
  },
  async readSystemClipboard() {
    if (this.clipNewer || !navigator.clipboard || !navigator.clipboard.read) return null;
    try {
      for (const it of await navigator.clipboard.read()) {
        const t = it.types.find(x => x.startsWith('image/'));
        if (t) return await blobToImageData(await it.getType(t), '', true);
      }
    } catch (e) { console.warn(e); }
    return null;
  },
  async paste(mode, src) {
    let img = src instanceof ImageData ? src : null;
    if (!img && src !== 'internal') img = await this.readSystemClipboard();
    if (!img) img = this.clip;
    if (!img) { msgbox(T('Die Zwischenablage enthält kein Bild.|The clipboard does not contain an image.')); return; }
    if (mode === 'new' || !this.doc) {
      const r = importAlpha(cloneImageData(img));
      this.addDoc(new ImageDoc(img.width, img.height, { img: r.img, trans: r.key })); return;
    }
    const d = this.doc, fi = cloneImageData(img);
    if (mode === 'trans') { const b = this.bg, fd = fi.data; for (let i = 0; i < fd.length; i += 4) if (fd[i] === b[0] && fd[i + 1] === b[1] && fd[i + 2] === b[2]) fd[i + 3] = 0; }
    const v = this.view, sc = v.scroller;
    const cx = (sc.scrollLeft + Math.min(sc.clientWidth, d.w * v.zoom) / 2) / v.zoom, cy = (sc.scrollTop + Math.min(sc.clientHeight, d.h * v.zoom) / 2) / v.zoom;
    d.begin(T('Einfügen|Paste'));
    d.setFloating(fi, Math.round(cx - fi.width / 2), Math.round(cy - fi.height / 2));
    d.end();
    if (!['mover', 'selection', 'freehand', 'wand', 'text'].includes(this.toolId)) this.setTool('mover');
    this.updateUI();
  },
  clearSel() {
    const d = this.doc; if (!d) return;
    d.begin(T('Löschen|Clear'), true);
    if (d.floating) { d.floating = null; d.redraw(); }
    else { const c = d.maskEdit ? grayOf(this.bg) : this.bg; d.applyEffect(s => { const o = new ImageData(s.width, s.height); fillRGBA(o.data, c); return o; }, 0, false); }
    d.end();
  },

  // ------------------------------------------------ Masken / Auswahl
  maskFrom(kind) {
    const d = this.doc, W = d.w, H = d.h, m = new ImageData(W, H), md = m.data;
    let v = null;
    if (kind === 'hidesel' || kind === 'showsel') v = d.sel ? d.sel.toFull(W, H) : new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) {
      let g = 255;
      if (kind === 'hideall') g = 0; else if (kind === 'hidesel') g = 255 - v[p]; else if (kind === 'showsel') g = v[p];
      else if (kind === 'image') { const i = p * 4, s = d.img.data; g = luma(s[i], s[i + 1], s[i + 2]); }
      const i = p * 4; md[i] = md[i + 1] = md[i + 2] = g; md[i + 3] = 255;
    }
    d.maskView = true;
    d.setMask(m, T('Neue Maske|New Mask'));
  },
  async maskLoad() {
    const d = this.doc, img = await loadImageFile(); if (!img) return;
    const r = img.width === d.w && img.height === d.h ? img : resizeImg(img, d.w, d.h, 'smart'), g = grayImg(r);
    d.maskView = true; d.setMask(g, T('Maske laden|Load Mask'));
  },
  async maskSave() { const d = this.doc; if (!d.mask) return; await saveBlobAs(await imageDataToBlob(d.mask, 'image/png'), baseName(d.name) + T('-maske.png|-mask.png'), 'image/png', 'png'); },
  selFromMask() {
    const d = this.doc; if (!d.mask) return;
    const f = new Uint8Array(d.w * d.h), m = d.mask.data; for (let i = 0; i < f.length; i++) f[i] = m[i * 4];
    d.begin(T('Auswahl aus Maske|Selection from Mask')); d.sel = Selection.fromFull(f, d.w, d.h); d.end(); d.redraw();
  },
  async selLoad() {
    const d = this.doc, img = await loadImageFile(); if (!img) return;
    const f = new Uint8Array(d.w * d.h), s = img.data;
    for (let y = 0; y < Math.min(d.h, img.height); y++) for (let x = 0; x < Math.min(d.w, img.width); x++) { const i = (y * img.width + x) * 4; f[y * d.w + x] = luma(s[i], s[i + 1], s[i + 2]); }
    d.begin(T('Auswahl laden|Load Selection')); d.sel = Selection.fromFull(f, d.w, d.h); d.end(); d.redraw();
  },
  async selSave() {
    const d = this.doc; if (!d.sel) return;
    const f = d.sel.toFull(d.w, d.h), img = new ImageData(d.w, d.h); for (let i = 0; i < f.length; i++) img.data.set([f[i], f[i], f[i], 255], i * 4);
    await saveBlobAs(await imageDataToBlob(img, 'image/png'), baseName(d.name) + T('-auswahl.png|-selection.png'), 'image/png', 'png');
  },
  seamless() {
    const d = this.doc, r = d.effectRect(); if (!r) return;
    const img = seamlessImg(cropImageData(d.composite(), r.x, r.y, r.w, r.h));
    this.addDoc(new ImageDoc(r.w, r.h, { img, name: T('Muster|Pattern') + (DOC_SEQ + 1) }));
  },
  duplicate() {
    const d = this.doc, img = d.composite();
    const n = new ImageDoc(d.w, d.h, { img, depth: d.depth, palette: d.palette && d.palette.map(c => c.slice()), trans: d.trans, transView: d.transView, dpi: d.dpi, name: T('Kopie von |Copy of ') + d.name });
    if (d.mask) n.mask = cloneImageData(d.mask);
    this.addDoc(n);
  },
  // Graustufen: die transparente Farbe wird auf einen im Bild unbenutzten Grauwert gelegt
  grayscale() {
    const d = this.doc, key = keyOf(d.trans); let nk = null;
    return this.busy(() => d.transform(T('Graustufen|Grey Scale'), (img, isMask) => {
      if (isMask) return img;
      const out = grayImg(img); if (key < 0) return out;
      const s = img.data, o = out.data, used = new Uint8Array(256);
      for (let i = 0; i < s.length; i += 4) if ((s[i] << 16 | s[i + 1] << 8 | s[i + 2]) !== key) used[o[i]] = 1;
      const g0 = Math.round(luma(d.trans[0], d.trans[1], d.trans[2])); let g = -1;
      for (let k = 0; k < 256 && g < 0; k++) for (const c of [g0 + k, g0 - k]) if (c >= 0 && c < 256 && !used[c]) { g = c; break; }
      if (g >= 0) { for (let i = 0; i < s.length; i += 4) if ((s[i] << 16 | s[i + 1] << 8 | s[i + 2]) === key) o[i] = o[i + 1] = o[i + 2] = g; nk = [g, g, g]; }
      return out;
    }, true, dd => { dd.depth = 'gray'; dd.palette = PAL_GRAY; dd.trans = nk; }));
  },
  fullscreen() {
    const d = this.doc; if (!d) return;
    const ov = h('div', { class: 'fsprev' }), cv = canvasFromImageData(d.showTrans ? keyToAlpha(d.composite(), d.trans) : d.composite()); cv.className = 'fsimg';
    ov.append(cv); document.body.append(ov);
    const close = () => { ov.remove(); removeEventListener('keydown', kd, true); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
    const kd = e => { e.preventDefault(); e.stopPropagation(); close(); };
    ov.addEventListener('pointerdown', close); addEventListener('keydown', kd, true);
    if (ov.requestFullscreen) ov.requestFullscreen().catch(() => {});
  },
  async exit() {
    if (this.docs().some(d => d.dirty) && !await confirmBox(T('Es gibt ungespeicherte Bilder. Trotzdem beenden?|There are unsaved images. Exit anyway?'))) return;
    this.allowUnload = true; window.close();
    setTimeout(() => msgbox(T('Der Browser erlaubt das Schließen dieses Fensters nicht. Bitte schließen Sie den Tab selbst.|The browser does not allow closing this window. Please close the tab yourself.')), 300);
  },

  // ------------------------------------------------ Befehle
  cmd(id) {
    if (CMD[id]) return CMD[id];
    const [k, a] = id.split(':');
    if (k === 'f') return { run: () => runFilter(a) };
    if (k === 'd') return { run: () => runDeform(a) };
    if (k === 'a') return { run: () => runAdjust(a) };
    if (k === 'dec') return { run: () => dlgDecreaseDepth(a === 'x' ? 'x' : +a) };
    if (k === 'cap') return { run: () => captureScreen(a), nodoc: true };
    if (k === 'mask') return { run: () => this.maskFrom(a), en: a === 'hidesel' || a === 'showsel' ? () => D() && !!D().sel : null };
    if (k === 'dock') return { nodoc: true, run: () => { Object.assign(this.prefs.show, { toolbar: true, tools: true, controls: true }); this.dock.setLayout(a === 'one' ? { rows: [['toolbar', 'tools', 'controls']], float: {} } : { rows: [['toolbar'], ['tools'], ['controls']], float: {} }); this.savePrefs(); this.applyPrefs(); } };
    if (k === 'tgl') return { nodoc: true, run: () => { this.prefs.show[a] = !this.prefs.show[a]; this.savePrefs(); this.applyPrefs(); }, chk: () => this.prefs.show[a] };
    return null;
  },
  itemEnabled(it) {
    if (it.run || it.sub) return true;
    if (!it.cmd) return false;
    const c = this.cmd(it.cmd); if (!c) return false;
    if (c.en) return !!c.en();
    return c.nodoc || !!this.doc;
  },
  itemChecked(it) { if (it.chk) return it.chk(); const c = it.cmd && this.cmd(it.cmd); return !!(c && c.chk && c.chk()); },
  runItem(it) {
    try {
      const r = it.run ? it.run() : this.cmd(it.cmd).run();
      if (r && r.then) r.then(() => this.updateUI(), e => { console.error(e); msgbox(e.message, { icon: 'error' }); });
      else this.updateUI();
    } catch (e) { console.error(e); msgbox(T('Fehler: |Error: ') + e.message, { icon: 'error' }); }
  },
  run(id) { this.runItem({ cmd: id }); },

  // ------------------------------------------------ Tastatur, Ziehen & Ablegen, Einfügen
  bindKeys() {
    addEventListener('keydown', e => {
      if (modalDepth > 0) return;
      if (this.menu.key(e)) { e.preventDefault(); return; }
      const tag = e.target.tagName || '', inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === ' ' && !inField) { this.spaceDown = true; e.preventDefault(); return; }
      if (inField && (!(e.ctrlKey || e.altKey) || ['c', 'v', 'x', 'a', 'z'].includes(e.key.toLowerCase()))) return;
      if ((e.key === 'Escape' || e.key === 'Enter') && this.tool.key && this.doc && this.tool.key(e)) { e.preventDefault(); return; }
      const k = keyString(e); if (!k) return;
      if (k === 'Ctrl+V') return; // läuft über das paste-Ereignis
      const it = KEYMAP[k];
      if (it) { e.preventDefault(); if (this.itemEnabled(it)) this.runItem(it); }
    });
    addEventListener('keyup', e => { if (e.key === ' ') this.spaceDown = false; });
    addEventListener('blur', () => { this.spaceDown = false; });
  },
  bindDrop() {
    const ws = this.ws;
    ws.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    ws.addEventListener('drop', async e => {
      e.preventDefault();
      const items = [...e.dataTransfer.items].filter(i => i.kind === 'file');
      const list = items.length ? items.map(i => ({ f: i.getAsFile(), hd: i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(() => null) : null }))
        : [...e.dataTransfer.files].map(f => ({ f, hd: null }));
      for (const { f, hd } of list) { if (!f) continue; const handle = await hd; await openFile(f, handle && handle.kind === 'file' ? handle : null); }
    });
  },
  bindClipboard() {
    document.addEventListener('paste', e => {
      if (modalDepth > 0) return;
      const tag = e.target.tagName || ''; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(i => i.type.startsWith('image/')), f = it && it.getAsFile();
      if (f && !this.clipNewer) blobToImageData(f, '', true).then(img => this.paste('new', img), () => this.paste('new', 'internal'));
      else this.paste('new', 'internal');
    });
  },
};

function keyString(e) {
  let k = e.key; if (!k || ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(k)) return null;
  let shift = e.shiftKey;
  if (k === '+' || e.code === 'NumpadAdd') { k = 'Plus'; shift = false; }
  else if (k === '-' || e.code === 'NumpadSubtract') { k = 'Minus'; shift = false; }
  else if (k === 'Delete') k = 'Del';
  else if (k.length === 1) k = k.toUpperCase();
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', shift && 'Shift', k].filter(Boolean).join('+');
}

// ---------------------------------------------------------------- Befehlstabelle
const CMD = {
  new: { run: () => dlgNew(), nodoc: true }, open: { run: () => openFiles(), nodoc: true }, browse: { run: () => browseFolder(), nodoc: true },
  close: { run: () => app.view && app.view.win.close() },
  save: { run: () => saveDoc(D(), 'save') }, saveas: { run: () => saveDoc(D(), 'as') }, savecopy: { run: () => saveDoc(D(), 'copy') },
  batch: { run: () => batchConvert(), nodoc: true }, acquire: { run: () => dlgAcquire(), nodoc: true }, scansource: { run: () => dlgSelectSource(), nodoc: true }, pagesetup: { run: () => dlgPageSetup() }, print: { run: () => printDoc(D()) }, prefs: { run: () => dlgPrefs(), nodoc: true }, exit: { run: () => app.exit(), nodoc: true },
  undo: { run: () => D().undoStep(), en: () => D() && (D().undo.length > 0 || !!D()._tx) },
  redo: { run: () => D().redoStep(), en: () => D() && D().redo.length > 0 },
  repeat: { run: () => app.lastFx.run(), en: () => D() && !!app.lastFx },
  cut: { run: () => app.copy(true), en: () => D() && !!D().sel }, copy: { run: () => app.copy(false) },
  pasteNew: { run: () => app.paste('new'), nodoc: true }, pasteSel: { run: () => app.paste('sel') }, pasteTrans: { run: () => app.paste('trans') },
  pasteSmart: { run: () => app.paste(D() ? 'sel' : 'new'), nodoc: true },
  clear: { run: () => app.clearSel() }, emptyClip: { run: () => { app.clip = null; }, nodoc: true, en: () => !!app.clip },
  fullscreen: { run: () => app.fullscreen() }, zoom1: { run: () => app.view.setZoom(1), en: () => !!app.view && app.view.zoom !== 1 },
  zoomin: { run: () => app.view.zoomStep(1) }, zoomout: { run: () => app.view.zoomStep(-1) },
  flip: { run: () => D().sel ? app.applyNow(T('Vertikal spiegeln|Flip'), s => flipImg(s, true), 0, false) : D().transform(T('Vertikal spiegeln|Flip'), img => flipImg(img, true)) },
  mirror: { run: () => D().sel ? app.applyNow(T('Horizontal spiegeln|Mirror'), s => flipImg(s, false), 0, false) : D().transform(T('Horizontal spiegeln|Mirror'), img => flipImg(img, false)) },
  rotate: { run: () => dlgRotate() }, borders: { run: () => dlgBorders() },
  croptosel: { run: () => { const d = D(), r = d.sel.clipRect(d.w, d.h); if (r) { d.transform(T('Auf Auswahl zuschneiden|Crop to Selection'), img => cropImageData(img, r.x, r.y, r.w, r.h)); app.fitAfterResize(d); } }, en: () => D() && !!D().sel },
  resample: { run: () => dlgResize('resample') }, resize: { run: () => dlgResize('resize') },
  deformBrowser: { run: () => browserDialog('deform') }, filterBrowser: { run: () => browserDialog('filter') },
  userfilter: { run: () => dlgUserFilter() }, arithmetic: { run: () => dlgArithmetic() }, imageinfo: { run: () => dlgImageInfo() },
  grayscale: { run: () => app.grayscale() },
  equalize: { run: () => app.applyNow(T('Ausgleichen|Equalize'), s => equalizeImg(s), 0) },
  stretch: { run: () => app.applyNow(T('Strecken|Stretch'), s => stretchImg(s), 0) },
  negative: { run: () => app.applyNow(T('Negativ|Negative Image'), s => negativeImg(s), 0) },
  editpal: { run: () => dlgEditPalette() }, loadpal: { run: () => loadPalette() }, savepal: { run: () => savePalette() },
  settrans: { run: () => dlgTransparency() },
  viewtrans: { run: () => D().setTransView(!D().transView), en: () => D() && !!D().trans, chk: () => D() && !!D().trans && D().transView },
  incdepth: { run: () => D().transform(T('Farbtiefe erhöhen|Increase Color Depth'), img => img, true, d => { d.depth = 24; d.palette = null; }), en: () => D() && D().depth !== 24 },
  countcolors: { run: () => msgbox(T('Anzahl der verwendeten Farben: |Number of colors used: ') + countColors(D().composite().data).toLocaleString()) },
  capsetup: { run: () => dlgCaptureSetup(), nodoc: true }, capstart: { run: () => captureScreen(app.prefs.capture.kind), nodoc: true },
  maskdel: { run: () => D().setMask(null, T('Maske löschen|Delete Mask')), en: () => D() && !!D().mask },
  maskinv: { run: () => { const d = D(), m = cloneImageData(d.mask); for (let i = 0; i < m.data.length; i += 4) { const v = 255 - m.data[i]; m.data[i] = m.data[i + 1] = m.data[i + 2] = v; } d.setMask(m, T('Maske umkehren|Invert Mask')); }, en: () => D() && !!D().mask },
  maskedit: { run: () => D().setMaskEdit(!D().maskEdit), en: () => D() && !!D().mask, chk: () => D() && D().maskEdit },
  maskview: { run: () => { D().maskView = !D().maskView; D().redraw(); }, en: () => D() && !!D().mask, chk: () => D() && D().maskView },
  maskload: { run: () => app.maskLoad() }, masksave: { run: () => app.maskSave(), en: () => D() && !!D().mask },
  selall: { run: () => { const d = D(); d.begin(T('Alles auswählen|Select All')); d.sel = Selection.rect(0, 0, d.w, d.h); d.end(); d.redraw(); } },
  selnone: { run: () => { const d = D(); d.begin(T('Auswahl aufheben|Select None')); d.sel = null; d.end(); d.redraw(); }, en: () => D() && (!!D().sel || !!D().floating) },
  selinv: { run: () => { const d = D(); d.begin(T('Auswahl umkehren|Invert Selection')); d.sel = invertSel(d.sel, d.w, d.h); d.end(); d.redraw(); } },
  float: { run: () => { const d = D(); d.begin(T('Schweben|Float'), true); d.floatSel(null); d.end(); }, en: () => D() && !!D().sel && !D().floating },
  defloat: { run: () => { const d = D(); d.begin(T('Verankern|Defloat')); d.end(); }, en: () => D() && !!D().floating },
  feather: { run: () => dlgSelModify('feather'), en: () => D() && !!D().sel }, expand: { run: () => dlgSelModify('expand'), en: () => D() && !!D().sel },
  contract: { run: () => dlgSelModify('contract'), en: () => D() && !!D().sel },
  selfrommask: { run: () => app.selFromMask(), en: () => D() && !!D().mask }, seamless: { run: () => app.seamless() },
  selload: { run: () => app.selLoad() }, selsave: { run: () => app.selSave(), en: () => D() && !!D().sel },
  cascade: { run: () => app.arrange('cascade'), nodoc: true }, tileh: { run: () => app.arrange('tileh'), nodoc: true }, tilev: { run: () => app.arrange('tilev'), nodoc: true },
  arrangeicons: { run: () => app.arrange('icons'), nodoc: true },
  newwin: { run: () => { const v = new ImageView(D(), { zoom: app.view.zoom, x: app.view.win.rect().x + 22, y: app.view.win.rect().y + 22 }); app.views.push(v); v.fitWindow(); v.ready = true; D().views.forEach(x => x.updateTitle()); WM.activate(v.win); app.activateView(v); } },
  duplicate: { run: () => app.duplicate() }, fit: { run: () => app.view.fitWindow() },
  help: { run: () => dlgHelp(), nodoc: true }, keys: { run: () => dlgShortcuts(), nodoc: true }, about: { run: () => dlgAbout(), nodoc: true },
  install: { run: () => app.install(), nodoc: true, en: () => !app.isInstalledApp() },
};

// ---------------------------------------------------------------- Menüs
const M = (label, cmd, key) => ({ label, cmd, key });
const filterItems = g => Object.keys(FILTERS).filter(k => FILTERS[k].g === g).map(k => M(FILTERS[k].n + (FILTERS[k].p ? '...' : ''), 'f:' + k));
const FILE_ITEMS = [
    M('&Neu...|&New...', 'new', 'Ctrl+N'), M('Ö&ffnen...|&Open...', 'open', 'Ctrl+O'), M('&Durchsuchen...|&Browse...', 'browse', 'Ctrl+B'), M('S&chließen|&Close', 'close'), '-',
    M('&Speichern|&Save', 'save', 'Ctrl+S'), M('Speichern &unter...|Save &As...', 'saveas', 'F12'), M('&Kopie speichern unter...|Save Cop&y As...', 'savecopy', 'Ctrl+F12'), '-',
    M('S&tapelkonvertierung...|Batch Con&version...', 'batch'), '-', M('Sc&annen...|Ac&quire...', 'acquire'), M('Quelle &wählen...|Se&lect Source...', 'scansource'), '-', M('Seite ein&richten...|Page Set&up...', 'pagesetup'), M('Dr&ucken...|&Print...', 'print', 'Ctrl+P'), '-',
    M('&Einstellungen...|Pr&eferences...', 'prefs'), M('RetroPaint &installieren...|&Install RetroPaint...', 'install'), '-'];
const EXIT_ITEM = M('&Beenden|E&xit', 'exit');
const MENUS = [
  { label: '&Datei|&File', static: [...FILE_ITEMS, EXIT_ITEM], items: () => [...FILE_ITEMS, ...recentMenuItems(), EXIT_ITEM] },
  { label: '&Bearbeiten|&Edit', items: [
    { label: '&Rückgängig|&Undo', cmd: 'undo', key: 'Ctrl+Z', lbl: () => { const d = D(), e = d && d.undo[d.undo.length - 1]; return T('&Rückgängig|&Undo') + (e ? ': ' + e.label : ''); } },
    { label: '&Wiederherstellen|&Redo', cmd: 'redo', key: 'Ctrl+Alt+Z', lbl: () => { const d = D(), e = d && d.redo[d.redo.length - 1]; return T('&Wiederherstellen|&Redo') + (e ? ': ' + e.label : ''); } },
    { label: 'Wieder&holen|Re&peat', cmd: 'repeat', key: 'Ctrl+Y', lbl: () => T('Wieder&holen|Re&peat') + (app.lastFx ? ': ' + app.lastFx.label : '') }, '-',
    M('&Ausschneiden|Cu&t', 'cut', 'Ctrl+X'), M('&Kopieren|&Copy', 'copy', 'Ctrl+C'),
    { label: '&Einfügen|&Paste', sub: [M('Als neues &Bild|As New &Image', 'pasteNew', 'Ctrl+V'), M('Als neue &Auswahl|As New &Selection', 'pasteSel', 'Ctrl+E'), M('Als &transparente Auswahl|As &Transparent Selection', 'pasteTrans', 'Ctrl+Shift+E')] },
    M('&Löschen|Cl&ear', 'clear', 'Del'), '-', M('Zwischenablage &leeren|E&mpty Clipboard', 'emptyClip')] },
  { label: '&Ansicht|&View', items: [
    M('&Vollbildvorschau|&Full Screen Preview', 'fullscreen', 'Shift+A'), M('&Normale Ansicht (1:1)|&Normal Viewing (1:1)', 'zoom1', 'Ctrl+Alt+N'),
    M('Ver&größern|Zoom &In', 'zoomin', 'Plus'), M('Ver&kleinern|Zoom &Out', 'zoomout', 'Minus'), '-',
    M('&Symbolleiste|&Toolbar', 'tgl:toolbar'), M('&Werkzeugpalette|T&ool Palette', 'tgl:tools'), M('&Farbpalette|&Color Palette', 'tgl:colors'),
    M('Steuer&palette|Co&ntrol Palette', 'tgl:controls'), M('&Histogramm|&Histogram Window', 'tgl:histogram'), M('Status&leiste|&Status Bar', 'tgl:status'), '-',
    { label: 'Leisten&anordnung|Toolbar La&yout', sub: [M('&Alle in einer Zeile|&Single Row', 'dock:one'), M('&Jede in eigener Zeile|&Separate Rows', 'dock:rows')] }] },
  { label: '&Bild|&Image', doc: true, items: [
    M('&Vertikal spiegeln|&Flip', 'flip', 'Ctrl+I'), M('&Horizontal spiegeln|&Mirror', 'mirror', 'Ctrl+M'), M('&Drehen...|&Rotate...', 'rotate', 'Ctrl+R'), '-',
    M('&Rand hinzufügen...|Add &Borders...', 'borders'), M('Auf Auswahl &zuschneiden|&Crop to Selection', 'croptosel', 'Shift+R'),
    M('Neu &aufbauen...|Resam&ple...', 'resample', 'Shift+S'), M('&Größe ändern...|Re&size...', 'resize'), '-',
    { label: '&Verformungen|D&eformations', sub: [M('Verformungs&browser...|Deformation &Browser...', 'deformBrowser'), '-', ...Object.keys(DEFORMS).map(k => M(DEFORMS[k].n + (DEFORMS[k].p.length ? '...' : ''), 'd:' + k))] }, '-',
    M('&Filterbrowser...|Fi&lter Browser...', 'filterBrowser'),
    { label: '&Weichzeichnen|Bl&ur', sub: filterItems('blur') }, { label: '&Kanten|&Edge', sub: filterItems('edge') }, { label: '&Rauschen|&Noise', sub: filterItems('noise') },
    { label: '&Schärfen|S&harpen', sub: filterItems('sharpen') }, { label: '&Andere|O&ther', sub: filterItems('other') },
    M('&Benutzerdefinierte Filter...|&User Defined Filters...', 'userfilter'), '-', M('A&rithmetik...|Ari&thmetic...', 'arithmetic'), '-',
    M('Bild&informationen...|Image &Information...', 'imageinfo', 'Shift+I')] },
  { label: '&Farben|&Colors', doc: true, items: [
    { label: '&Anpassen|&Adjust', sub: [M('&Helligkeit/Kontrast...|&Brightness/Contrast...', 'a:bc', 'Shift+B'), M('&Gammakorrektur...|&Gamma Correction...', 'a:gamma', 'Shift+G'),
      M('&Lichter/Mitteltöne/Schatten...|H&ighlight/Midtone/Shadow...', 'a:hms', 'Shift+M'), M('&Farbton/Sättigung/Helligkeit...|&Hue/Saturation/Lightness...', 'a:hsl', 'Shift+H'),
      M('&Rot/Grün/Blau...|&Red/Green/Blue...', 'a:rgb', 'Shift+U')] },
    M('&Kolorieren...|Colori&ze...', 'a:colorize', 'Shift+L'), M('&Graustufen|Gr&ey Scale', 'grayscale'),
    { label: '&Histogrammfunktionen|Hi&stogram Functions', sub: [M('&Ausgleichen|&Equalize', 'equalize', 'Shift+E'), M('&Strecken|&Stretch', 'stretch', 'Shift+T')] },
    M('&Negativ|&Negative Image', 'negative'), M('&Posterisieren...|&Posterize...', 'a:posterize', 'Shift+Z'), M('&Solarisieren...|Sol&arize...', 'a:solarize'), '-',
    M('Palette &bearbeiten...|&Edit Palette...', 'editpal', 'Shift+P'), M('Palette &laden...|&Load Palette...', 'loadpal'), M('Palette &speichern...|Sa&ve Palette...', 'savepal'),
    M('Palettentransparenz &festlegen...|Set Palette &Transparency...', 'settrans'), M('Palettentransparenz anze&igen|V&iew Palette Transparency', 'viewtrans'), '-',
    { label: 'Farbtiefe &erhöhen|In&crease Color Depth', sub: [M('&16 Millionen Farben (24 Bit)|&16 Million Colors (24 bit)', 'incdepth')] },
    { label: 'Farbtiefe &verringern|&Decrease Color Depth', sub: [M('&2 Farben (1 Bit)...|&2 Colors (1 bit)...', 'dec:2'), M('&16 Farben (4 Bit)...|1&6 Colors (4 bit)...', 'dec:16'),
      M('&256 Farben (8 Bit)...|2&56 Colors (8 bit)...', 'dec:256'), M('&32 K Farben (15 Bit)...|&32K Colors (15 bit)...', 'dec:32768'), M('&64 K Farben (16 Bit)...|&64K Colors (16 bit)...', 'dec:65536'),
      M('&X Farben (4/8 Bit)...|&X Colors (4/8 bit)...', 'dec:x')] }, '-',
    M('Verwendete Farben &zählen|C&ount Colors Used', 'countcolors')] },
  { label: '&Masken|&Masks', doc: true, items: [
    { label: '&Neu|&New', sub: [M('Alles &verbergen|&Hide All', 'mask:hideall'), M('Alles &zeigen|&Show All', 'mask:showall'), M('&Auswahl verbergen|Hide S&election', 'mask:hidesel'),
      M('Auswahl z&eigen|Show Se&lection', 'mask:showsel'), M('Aus &Bild|From &Image', 'mask:image')] },
    M('&Löschen|&Delete', 'maskdel'), M('&Umkehren|In&vert', 'maskinv'), '-', M('&Bearbeiten|&Edit', 'maskedit', 'Ctrl+K'), M('&Anzeigen|Vie&w', 'maskview', 'Ctrl+Alt+V'), '-',
    M('Von Datenträger &laden...|&Load from Disk...', 'maskload'), M('Auf Datenträger &speichern...|&Save to Disk...', 'masksave')] },
  { label: 'A&uswahl|&Selections', doc: true, items: [
    M('&Alles auswählen|Select &All', 'selall', 'Ctrl+A'), M('Auswahl a&ufheben|Select &None', 'selnone', 'Ctrl+D'), M('Auswahl &umkehren|&Invert', 'selinv', 'Ctrl+Shift+I'), '-',
    M('&Schweben|&Float', 'float', 'Ctrl+F'), M('&Verankern|&Defloat', 'defloat', 'Ctrl+Shift+F'), '-',
    { label: 'Ä&ndern|&Modify', sub: [M('&Weiche Kante...|&Feather...', 'feather'), M('&Erweitern...|&Expand...', 'expand'), M('&Verkleinern...|&Contract...', 'contract')] },
    M('Aus &Maske|From M&ask', 'selfrommask'), M('In &nahtloses Muster umwandeln|Convert to Seamless &Pattern', 'seamless'), '-',
    M('Von Datenträger &laden...|&Load from Disk...', 'selload'), M('Auf Datenträger s&peichern...|Sa&ve to Disk...', 'selsave')] },
  { label: '&Aufnahme|Ca&pture', items: [M('&Einrichten...|&Setup...', 'capsetup'), M('&Starten|S&tart', 'capstart', 'Shift+C')] },
  { label: '&Fenster|&Window', doc: true, items: () => [
    M('&Überlappend|&Cascade', 'cascade', 'Shift+F5'), M('&Untereinander|Tile &Horizontally', 'tileh', 'Shift+F4'), M('&Nebeneinander|Tile &Vertically', 'tilev'), M('&Symbole anordnen|&Arrange Icons', 'arrangeicons'), '-',
    M('Neues &Fenster|&New Window', 'newwin', 'Shift+W'), M('&Duplizieren|&Duplicate', 'duplicate', 'Shift+D'), M('An Bild &anpassen|&Fit to Image', 'fit'),
    ...(app.views.length ? ['-'] : []),
    ...app.views.slice(0, 9).map((v, i) => ({ label: `&${i + 1} ${v.win.ttl.textContent.replace(/&/g, '')}`, run: () => { if (v.win.min) v.win.restore(); WM.activate(v.win); }, chk: () => app.view === v }))] },
  { label: '&Hilfe|&Help', items: [M('&Hilfethemen|&Help Topics', 'help', 'F1'), M('&Tastaturbelegung|&Keyboard Shortcuts', 'keys'), '-', M('&Info über RetroPaint...|&About RetroPaint...', 'about')] },
];
const TOOLBAR = [
  [['new', 'new'], ['open', 'open'], ['save', 'save'], ['print', 'print']],
  [['undo', 'undo'], ['cut', 'cut'], ['copy', 'copy'], ['paste', 'pasteSmart', 'Einfügen|Paste']],
  [['fullscreen', 'fullscreen'], ['normal', 'zoom1']],
  [['tooltgl', 'tgl:tools', 'Werkzeugpalette ein/aus|Toggle Tool Palette'], ['ctrltgl', 'tgl:controls', 'Steuerpalette ein/aus|Toggle Control Palette'], ['colortgl', 'tgl:colors', 'Farbpalette ein/aus|Toggle Color Palette'], ['histtgl', 'tgl:histogram', 'Histogramm ein/aus|Toggle Histogram Window']],
  [['help', 'help', 'Hilfe|Help']],
  [['install', 'install', 'RetroPaint als App installieren|Install RetroPaint as an App']]];
const KEYMAP = {}, CMD_LABEL = {};
(function walk(items) {
  for (const it of typeof items === 'function' ? [] : items) {
    if (!it || it === '-') continue;
    if (it.sub) walk(it.sub);
    if (it.cmd && !CMD_LABEL[it.cmd]) CMD_LABEL[it.cmd] = T(it.label);
    if (it.key && it.cmd) KEYMAP[it.key] = it;
  }
})(MENUS.flatMap(m => typeof m.items === 'function' ? (m.static || []) : m.items));
for (const [k, cmd] of [['Shift+F5', 'cascade'], ['Shift+F4', 'tileh'], ['Shift+W', 'newwin'], ['Shift+D', 'duplicate']]) KEYMAP[k] = { cmd };
KEYMAP['Ctrl+Shift+Z'] = { cmd: 'redo' };
Object.assign(CMD_LABEL, { cascade: T('Überlappend|Cascade'), help: T('Hilfethemen|Help Topics') });

// ---------------------------------------------------------------- Selbsttest (?selftest)
async function selfTest() {
  const log = (...a) => console.log('[SELFTEST]', ...a); let fails = 0;
  const ok = async (name, fn) => { try { await fn(); log('ok', name); } catch (e) { fails++; console.error('[SELFTEST] FAIL ' + name + ': ' + (e && e.stack || e)); } };
  const assert = (c, m) => { if (!c) throw new Error('assert: ' + m); };
  const doc = new ImageDoc(320, 240, { bg: [255, 255, 255] }); app.addDoc(doc);
  const v = app.view, ev = { shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 };
  const stroke = (id, btn = 0) => { app.setTool(id); const t = app.tool; t.down(v, ev, { x: 20, y: 20 }, btn); for (let i = 0; i < 25; i++) t.move(v, ev, { x: 20 + i * 5, y: 20 + i * 3 }, btn); t.up(v, ev, { x: 145, y: 95 }, btn); };
  await ok('paintbrush', () => { app.setFG([255, 0, 0]); stroke('paintbrush'); assert(doc.pixel(70, 50)[1] < 200, 'painted'); });
  for (const id of ['airbrush', 'eraser', 'replacer']) await ok(id, () => stroke(id));
  for (const [m] of RETOUCH_MODES) await ok('retouch ' + m, () => { app.opts.retouch.mode = m; stroke('retouch'); });
  for (const p of PAPERS) await ok('paper ' + p[0], () => { app.opts.paintbrush.paper = p[0]; stroke('paintbrush'); });
  app.opts.paintbrush.paper = 'none';
  for (const [s] of BRUSH_SHAPES) await ok('shape ' + s, () => { app.opts.paintbrush.shape = s; stroke('paintbrush'); });
  app.opts.paintbrush.shape = 'round';
  await ok('clone', () => { app.setTool('clone'); const t = app.tool; t.down(v, ev, { x: 30, y: 30 }, 2); t.down(v, ev, { x: 200, y: 150 }, 0); t.move(v, ev, { x: 240, y: 170 }, 0); t.up(v, ev, { x: 240, y: 170 }, 0); });
  await ok('line normal', () => { app.setTool('line'); app.opts.line.type = 'normal'; const t = app.tool; t.down(v, ev, { x: 5, y: 5 }, 0); t.move(v, ev, { x: 300, y: 200 }, 0); t.up(v, ev, { x: 300, y: 200 }, 0); });
  await ok('line bezier', () => { app.opts.line.type = 'bezier'; const t = app.tool; t.down(v, ev, { x: 5, y: 200 }, 0); t.move(v, ev, { x: 300, y: 10 }, 0); t.up(v, ev, {}, 0); t.down(v, ev, { x: 50, y: 10 }, 0); t.up(v, ev, {}, 0); t.down(v, ev, { x: 250, y: 230 }, 0); assert(!t.st, 'bezier committed'); });
  await ok('line free', () => { app.opts.line.type = 'free'; app.opts.line.width = 5; const t = app.tool; t.down(v, ev, { x: 10, y: 100 }, 0); for (let i = 0; i < 30; i++) t.move(v, ev, { x: 10 + i * 8, y: 100 + Math.sin(i) * 20 }, 0); t.up(v, ev, {}, 0); app.opts.line.type = 'normal'; app.opts.line.width = 1; });
  for (const ty of ['rect', 'square', 'ellipse', 'circle']) for (const st of ['outline', 'fill']) await ok(`shape ${ty} ${st}`, () => { app.setTool('shapes'); Object.assign(app.opts.shapes, { type: ty, style: st, width: 3 }); const t = app.tool; t.down(v, ev, { x: 160, y: 120 }, 0); t.move(v, ev, { x: 200, y: 150 }, 0); t.up(v, ev, {}, 0); });
  for (const st of ['solid', 'linear', 'rect', 'sunburst', 'pattern']) for (const m of ['none', 'rgb', 'hue', 'bright']) await ok(`fill ${st} ${m}`, () => { app.setTool('fill'); Object.assign(app.opts.fill, { style: st, match: m, paper: st === 'solid' ? 'canvas' : 'none' }); app.tool.down(v, ev, { x: 300, y: 230 }, 0); });
  await ok('selection rect + move', () => {
    app.setTool('selection'); app.opts.selection.type = 'rect'; const t = app.tool;
    t.down(v, ev, { x: 10, y: 10 }, 0); t.move(v, ev, { x: 110, y: 90 }, 0); t.up(v, ev, {}, 0); assert(doc.sel && doc.sel.w === 100, 'sel w');
    t.down(v, ev, { x: 50, y: 50 }, 0); t.move(v, ev, { x: 80, y: 70 }, 0); t.up(v, ev, {}, 0); assert(doc.floating && doc.floating.x === 40, 'floating moved');
    app.run('defloat'); assert(!doc.floating, 'defloated');
  });
  await ok('selection ellipse feather add/sub', () => { app.opts.selection.type = 'ellipse'; app.opts.selection.feather = 5; const t = app.tool; t.down(v, { ...ev, shiftKey: true }, { x: 200, y: 100 }, 0); t.move(v, ev, { x: 240, y: 140 }, 0); t.up(v, ev, {}, 0); t.down(v, { ...ev, ctrlKey: true }, { x: 30, y: 30 }, 0); t.move(v, ev, { x: 60, y: 60 }, 0); t.up(v, ev, {}, 0); app.opts.selection.feather = 0; assert(doc.sel, 'sel'); });
  await ok('paint in selection', () => stroke('paintbrush'));
  await ok('mover right-drag', () => { app.setTool('mover'); const t = app.tool; t.down(v, ev, { x: 0, y: 0 }, 2); t.move(v, ev, { x: 5, y: 5 }, 2); t.up(v, ev, {}, 2); });
  await ok('wand', () => { app.setTool('wand'); app.tool.down(v, ev, { x: 315, y: 5 }, 0); assert(doc.sel, 'wand sel'); });
  await ok('freehand', () => { app.setTool('freehand'); const t = app.tool; app.opts.freehand.type = 'free'; t.down(v, { ...ev, shiftKey: true }, { x: 100, y: 100 }, 0); for (const p of [[150, 100], [160, 160], [100, 150]]) t.move(v, ev, { x: p[0], y: p[1] }, 0); t.up(v, ev, {}, 0); });
  await ok('sel ops', () => { app.run('selinv'); app.run('selall'); doc.sel = morphSel(doc.sel, 3, false).clipTo(doc.w, doc.h); doc.sel = morphSel(doc.sel, 2, true).clipTo(doc.w, doc.h); app.run('float'); app.run('defloat'); app.run('selnone'); assert(!doc.sel, 'none'); });
  await ok('dropper', () => { app.setTool('dropper'); app.tool.down(v, ev, { x: 1, y: 1 }, 2); });
  await ok('text', () => { const img = renderTextImg({ ...app.opts.text, text: 'Hallo Welt\nZeile 2', underline: true }, [0, 0, 255]); assert(img.width > 20, 'text w'); doc.begin('Text'); doc.setFloating(img, 10, 10); doc.end(); app.run('defloat'); });
  for (const id in FILTERS) await ok('filter ' + id, () => { const F = FILTERS[id], p = schemaDefaults(F.p); doc.begin(id); doc.applyEffect(s => F.f(s, p), typeof F.pad === 'function' ? F.pad(p) : (F.pad || 0)); doc.end(); });
  for (const id in DEFORMS) await ok('deform ' + id, () => { const p = schemaDefaults(DEFORMS[id].p); doc.begin(id); doc.applyEffect(s => deformFx(DEFORMS[id])(s, p), 0); doc.end(); });
  for (const id in ADJUST) await ok('adjust ' + id, () => { const p = schemaDefaults(ADJUST[id].s); if (id === 'bc') { p.b = 10; p.c = 20; } doc.begin(id); doc.applyEffect(s => ADJUST[id].f(s, p), 0); doc.end(); });
  for (const c of ['equalize', 'stretch', 'negative', 'flip', 'mirror', 'grayscale', 'incdepth', 'duplicate', 'seamless']) await ok('cmd ' + c, async () => { app.activateView(v); await CMD[c].run(); });
  app.activateView(v); WM.activate(v.win);
  await ok('user filter', () => { doc.begin('uf'); doc.applyEffect(s => convolve(s, USER_FILTER_DEFAULTS[1].k, 5, 1, 0), 2); doc.end(); });
  await ok('masks', () => {
    doc.sel = Selection.rect(50, 50, 100, 80); app.maskFrom('hidesel'); assert(doc.mask, 'mask');
    doc.sel = null; const before = doc.pixel(60, 60).join(); stroke('paintbrush'); assert(doc.pixel(60, 60).join() === before, 'mask protects');
    doc.setMaskEdit(true); stroke('airbrush'); doc.setMaskEdit(false); app.run('maskinv'); app.run('selfrommask'); app.run('maskdel'); assert(!doc.mask, 'mask deleted');
  });
  await ok('geometry', () => {
    doc.transform('r', img => rotateImg(img, 33, [0, 0, 0])); doc.transform('r90', img => rotateImg(img, 90, [0, 0, 0]));
    doc.transform('rs', img => resizeImg(img, 200, 150, 'smart')); doc.transform('px', img => resizeImg(img, 400, 300, 'pixel')); doc.transform('bd', img => addBordersImg(img, 5, 5, 10, 10, [0, 0, 255]));
    doc.transform('crop', img => cropImageData(img, 10, 10, 300, 200)); assert(doc.w === 300 && doc.h === 200, 'crop size');
  });
  await ok('undo/redo all', () => { const n = doc.undo.length; while (doc.undo.length) doc.undoStep(); assert(doc.w === 320 && doc.h === 240, 'size restored'); while (doc.redo.length) doc.redoStep(); assert(doc.undo.length === n, 'redo count ' + doc.undo.length + ' ' + n); });
  await ok('quantize + GIF roundtrip', async () => {
    const img = doc.composite(), pal = medianCut(img.data, 256); assert(pal.length <= 256 && pal.length > 2, 'pal');
    for (const dm of ['none', 'ordered', 'fs']) mapToPalette(img, pal, dm);
    const rnd = new ImageData(211, 173); for (let i = 0; i < rnd.data.length; i += 4) { const c = (Math.random() * 256) | 0; rnd.data.set([c, (c * 7) & 255, (c * 13) & 255, 255], i); }
    for (const test of [rnd, mapToPalette(img, medianCut(img.data, 16), 'fs').out]) {
      const p2 = exactPalette(test.data, 256), m = mapToPalette(test, p2, 'none'), blob = encodeGIF(test.width, test.height, m.idx, p2);
      const back = await blobToImageData(blob, 'x.gif');
      let diff = 0; for (let i = 0; i < back.data.length; i++) if (back.data[i] !== test.data[i]) diff++;
      assert(diff === 0, 'gif roundtrip diff ' + diff);
    }
  });
  await ok('BMP/TGA/PCX roundtrip', async () => {
    const img = doc.composite();
    for (const [enc, name] of [[encodeBMP, 'a.bmp'], [encodeTGA, 'a.tga'], [encodePCX, 'a.pcx']]) {
      const back = await blobToImageData(enc(img), name); let diff = 0;
      for (let i = 0; i < back.data.length; i++) if (back.data[i] !== img.data[i]) diff++;
      assert(back.width === img.width && diff === 0, name + ' diff ' + diff);
    }
  });
  await ok('encode all', async () => { for (const [e] of SAVE_TYPES) { const b = await encodeDoc(doc, e, 85); assert(b.size > 100, e); } });
  await ok('copy/paste internal', async () => { doc.sel = Selection.rect(0, 0, 50, 50); app.clipNewer = true; await app.copy(false); app.clipNewer = true; await app.paste('sel', 'internal'); assert(doc.floating, 'pasted'); app.run('defloat'); await app.paste('new', 'internal'); });
  await ok('palette edit+decrease', async () => {
    app.activateView(v); const mapped = mapToPalette(doc.composite(), PAL_WIN16, 'fs');
    doc.transform('dec', () => mapped.out, true, d => { d.depth = 4; d.palette = PAL_WIN16; }); assert(countColors(doc.img.data) <= 16, 'colors');
    assert(parsePalette(new TextEncoder().encode(palToJASC(PAL_WIN16)).buffer).length === 16, 'pal parse');
  });
  const same = (a, b) => { if (a.width !== b.width || a.height !== b.height) return false; for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) return false; return true; };
  const tiffBack = async (img, o) => decodeTIFF(new Uint8Array(await encodeTIFF(img, o).arrayBuffer()));
  await ok('TIFF roundtrip', async () => {
    app.activateView(v); const img = doc.composite();
    assert(same(await tiffBack(img), img), 'rgb');
    const m = mapToPalette(img, PAL_WIN16, 'none'); assert(same(await tiffBack(m.out, { pal: PAL_WIN16, idx: m.idx }), m.out), 'pal16');
    const bw = new ImageData(37, 11); for (let i = 0; i < bw.data.length; i += 4) { const c = (i / 4) % 3 ? 255 : 0; bw.data.set([c, c, c, 255], i); }
    const pal2 = [[0, 0, 0], [255, 255, 255]]; assert(same(await tiffBack(bw, { pal: pal2, idx: mapToPalette(bw, pal2).idx }), bw), 'pal2');
    const g = grayImg(img); assert(same(await tiffBack(g, { gray: true }), g), 'gray');
    const k = cloneImageData(img), key = [255, 0, 255]; for (let y = 5; y < 25; y++) for (let x = 5; x < 45; x++) k.data.set([...key, 255], (y * k.width + x) * 4);
    const ka = await tiffBack(k, { key }); let bad = 0;
    for (let i = 0; i < k.data.length; i += 4) { const isK = k.data[i] === 255 && k.data[i + 1] === 0 && k.data[i + 2] === 255; if (ka.data[i + 3] !== (isK ? 0 : 255) || (!isK && (ka.data[i] !== k.data[i] || ka.data[i + 2] !== k.data[i + 2]))) bad++; }
    assert(bad === 0, 'rgba key ' + bad);
    const rnd = new Uint8Array(300000); for (let i = 0; i < rnd.length; i++) rnd[i] = i % 7000 < 3000 ? (Math.random() * 256) | 0 : (i >> 6) & 255;
    const dec = tiffLZWDecode(tiffLZWEncode(rnd), rnd.length); let diff = 0; for (let i = 0; i < rnd.length; i++) if (dec[i] !== rnd[i]) diff++;
    assert(diff === 0, 'lzw ' + diff);
    const pb = unpackBits(new Uint8Array([2, 1, 2, 3, 0xFD, 9, 0x80, 0, 7]), 9); assert(pb.join() === '1,2,3,9,9,9,9,7,0', 'packbits ' + pb.join());
    const viaFile = await readImageFile(new File([encodeTIFF(m.out, { pal: PAL_WIN16, idx: m.idx })], 't.tif')); assert(viaFile.depth === 4 && same(viaFile.img, m.out), 'readImageFile tif');
  });
  await ok('transparency', async () => {
    const t = new ImageData(40, 30), td = t.data;
    for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) { const i = (y * 40 + x) * 4; td.set(x < 20 ? [x * 12, (y % 5) * 40, 60, 255] : [10, 20, 30, 0], i); }
    td[(1 * 40 + 1) * 4 + 3] = 200; td[(2 * 40 + 2) * 4 + 3] = 100;
    const r = importAlpha(cloneImageData(t)); assert(r.key && r.semi, 'key');
    const rk = keyOf(r.key), px = (im, x, y) => { const i = (y * im.width + x) * 4; return im.data[i] << 16 | im.data[i + 1] << 8 | im.data[i + 2]; };
    assert(px(r.img, 30, 10) === rk && px(r.img, 2, 2) === rk && px(r.img, 1, 1) !== rk && px(r.img, 5, 5) !== rk, 'key pixels');
    const pal = exactPalette(r.img.data, 256), d2 = new ImageDoc(40, 30, { img: r.img, trans: r.key, palette: pal, depth: 8, name: 'trans' });
    app.addDoc(d2); const v2 = app.view;
    assert(d2.ctx.getImageData(30, 10, 1, 1).data[3] === 0 && d2.ctx.getImageData(5, 5, 1, 1).data[3] === 255, 'shown transparent');
    app.run('viewtrans'); assert(!d2.transView && d2.ctx.getImageData(30, 10, 1, 1).data[3] === 255, 'view off'); app.run('viewtrans');
    const alphaOK = (back, src, exact) => { let bad = 0; for (let i = 0; i < src.data.length; i += 4) { const isK = (src.data[i] << 16 | src.data[i + 1] << 8 | src.data[i + 2]) === rk; if ((back.data[i + 3] < 128) !== isK || (exact && !isK && (back.data[i] !== src.data[i] || back.data[i + 1] !== src.data[i + 1] || back.data[i + 2] !== src.data[i + 2]))) bad++; } return bad; };
    for (const ext of ['gif', 'png', 'tif', 'webp']) { const b = await encodeDoc(d2, ext, 100), back = await blobToImageData(b, 'x.' + ext, true); const bad = alphaOK(back, r.img, ext !== 'webp'); assert(bad === 0, ext + ' alpha ' + bad); }
    const flat = await blobToImageData(await encodeDoc(d2, 'bmp', 90, { flatten: [255, 255, 255] }), 'x.bmp'); assert(px(flat, 30, 10) === 0xFFFFFF, 'flatten bmp');
    const big = new ImageData(64, 64); for (let i = 0; i < big.data.length; i += 4) big.data.set([(i * 7) & 255, (i * 3) & 255, (i >> 6) & 255, 255], i);
    for (let i = 0; i < 64 * 10 * 4; i += 4) big.data.set([1, 2, 3, 255], i);
    const d3 = new ImageDoc(64, 64, { img: big, trans: [1, 2, 3], name: 'big' }); const k3 = keyOf([1, 2, 3]);
    const bp = await blobToImageData(await encodeDoc(d3, 'png', 90), 'x.png', true); let badp = 0;
    for (let i = 0; i < big.data.length; i += 4) { const isK = (big.data[i] << 16 | big.data[i + 1] << 8 | big.data[i + 2]) === k3; if ((bp.data[i + 3] === 0) !== isK || (!isK && bp.data[i] !== big.data[i])) badp++; }
    assert(badp === 0, 'png truecolor tRNS ' + badp);
    const bg = await blobToImageData(await encodeDoc(d3, 'gif', 90), 'x.gif', true); let badg = 0;
    for (let i = 0; i < big.data.length; i += 4) { const isK = (big.data[i] << 16 | big.data[i + 1] << 8 | big.data[i + 2]) === k3; if ((bg.data[i + 3] === 0) !== isK) badg++; }
    assert(badg === 0, 'gif quantized key ' + badg);
    const p55 = px(d2.img, 5, 5); d2.begin('neg'); d2.applyEffect(s => negativeImg(s), 0); d2.end(); assert(px(d2.img, 30, 10) === rk && px(d2.img, 5, 5) !== p55, 'effect keeps transparent');
    d2.undoStep();
    d2.setTrans(null, 'none'); assert(!d2.trans, 'trans off'); d2.undoStep(); assert(sameColor(d2.trans, r.key), 'undo trans');
    app.activateView(v2); await app.grayscale(); assert(d2.trans && d2.trans[0] === d2.trans[1] && px(d2.img, 30, 10) === keyOf(d2.trans), 'grayscale key');
    let cnt = 0; for (let i = 0; i < d2.img.data.length; i += 4) if ((d2.img.data[i] << 16 | d2.img.data[i + 1] << 8 | d2.img.data[i + 2]) === keyOf(d2.trans)) cnt++;
    assert(cnt === 20 * 30 + 1, 'grayscale key count ' + cnt);
    d3.trans = [1, 2, 3]; app.addDoc(d3); const pal16 = medianCut(withoutKey(big.data, k3), 15).concat([[1, 2, 3]]), m16 = mapToPalette(big, pal16, 'fs', k3, 15);
    let ck = 0; for (let i = 0; i < 64 * 64; i++) if (m16.idx[i] === 15) ck++; assert(ck === 640, 'decrease keeps key ' + ck);
    for (const d of [d2, d3]) {
      app.activateView(d.views[0]); const pr = dlgTransparency(); await sleep(30);
      const ov = document.querySelector('.modal'); assert(ov && (d !== d2 || ov.querySelectorAll('.palcell').length === d2.palette.length), 'dialog ' + d.name); ov.closeDialog('cancel'); await pr;
      for (const vv of [...d.views]) { vv.win.close(true); app.removeView(vv); }
    }
    app.activateView(v);
  });
  await ok('text dialog fonts', async () => {
    app.activateView(v); const pr = textDialog(v, { x: 10, y: 10 }, 0); await sleep(30);
    const sel = document.querySelector('.modal .fontsel'); assert(sel && sel.options.length > FONT_GENERIC.length + 2, 'fonts ' + (sel && sel.options.length));
    log('fonts', sel.options.length); document.querySelector('.modal').closeDialog('cancel'); await pr;
  });
  await ok('recent files', async () => {
    const prev = app.prefs.recentCount; app.prefs.recentCount = 4; app.activateView(v);
    const f = new File([await encodeDoc(doc, 'png', 90)], 'selftest-recent.png', { type: 'image/png' });
    await addRecent(f, null); await addRecent(f, null);
    assert(app.recent[0] && app.recent[0].name === 'selftest-recent.png', 'added');
    assert(app.recent.filter(r => r.name === 'selftest-recent.png').length === 1, 'dedupe');
    const items = recentMenuItems(); assert(items.length >= 2 && items[0].lbl().includes('selftest-recent.png'), 'menu');
    const n = app.views.length; await openRecent(app.recent[0]); assert(app.views.length === n + 1, 'reopened');
    const nv = app.view; nv.win.close(true); app.removeView(nv);
    for (const r of app.recent.filter(r => r.name === 'selftest-recent.png')) await removeRecent(r.id);
    app.prefs.recentCount = prev; app.activateView(v); WM.activate(v.win);
  });
  await ok('palette images keep their palette', async () => {
    const pk = c => c[0] << 16 | c[1] << 8 | c[2];
    const onlyPal = (d, pal) => { const s = new Set(pal.map(pk)), p = d.img.data; for (let i = 0; i < p.length; i += 4) if (!s.has(p[i] << 16 | p[i + 1] << 8 | p[i + 2])) return false; return true; };
    const bw = [[0, 0, 0], [255, 255, 255]], d1 = new ImageDoc(120, 90, { bg: [255, 255, 255], depth: 1, palette: bw }), v1 = app.addDoc(d1);
    const st = id => { app.setTool(id); const t = app.tool; t.down(v1, ev, { x: 10, y: 10 }, 0); for (let i = 0; i < 20; i++) t.move(v1, ev, { x: 10 + i * 5, y: 10 + i * 3 }, 0); t.up(v1, ev, { x: 110, y: 70 }, 0); };
    const fg0 = app.fg, bg0 = app.bg; app.setFG([255, 0, 0]); app.setBG([0, 200, 0]);
    assert(sameColor(toolColor(0), [0, 0, 0]) && d1.noAA, 'tool color');
    st('paintbrush'); assert(onlyPal(d1, bw), 'paintbrush'); st('airbrush'); assert(onlyPal(d1, bw), 'airbrush');
    app.setTool('line'); Object.assign(app.opts.line, { type: 'normal', aa: true, width: 4 }); const lt = app.tool; lt.down(v1, ev, { x: 3, y: 80 }, 0); lt.move(v1, ev, { x: 115, y: 5 }, 0); lt.up(v1, ev, { x: 115, y: 5 }, 0);
    assert(onlyPal(d1, bw), 'line');
    const ti = renderTextImg({ ...app.opts.text, aa: true, size: 20, text: 'Ab' }, [200, 30, 30]); d1.begin('text'); d1.setFloating(ti, 5, 5);
    assert([...ti.data].every((x, i) => i % 4 !== 3 || x === 0 || x === 255), 'text alpha'); d1.defloat(); d1.end(); assert(onlyPal(d1, bw), 'text');
    const pic = new ImageData(30, 20); for (let i = 0; i < pic.data.length; i += 4) pic.data.set([i % 256, (i * 7) % 256, 90, 255], i);
    await app.paste('sel', pic); assert(d1.floating && [...d1.floating.img.data].every((x, i) => i % 4 === 3 || x === 0 || x === 255), 'pasted'); app.run('defloat'); assert(onlyPal(d1, bw), 'paste');
    await app.applyNow('fx', s => { const o = cloneImageData(s); for (let i = 0; i < o.data.length; i += 4) o.data[i] = o.data[i + 1] = o.data[i + 2] = (i >> 2) % 256; return o; }, 0);
    assert(onlyPal(d1, bw), 'effect');
    const d2 = new ImageDoc(60, 40, { bg: [255, 255, 255], depth: 'gray', palette: PAL_GRAY }), v2 = app.addDoc(d2);
    app.setTool('paintbrush'); const pt = app.tool; pt.down(v2, ev, { x: 5, y: 5 }, 0); pt.move(v2, ev, { x: 50, y: 30 }, 0); pt.up(v2, ev, { x: 50, y: 30 }, 0);
    const gp = d2.img.data; assert([...Array(gp.length / 4).keys()].every(i => gp[i * 4] === gp[i * 4 + 1] && gp[i * 4] === gp[i * 4 + 2]), 'gray') ; assert(gp.some((x, i) => i % 4 === 0 && x < 255), 'gray painted');
    const gpal = PAL_GRAY.map(c => c.slice()); gpal[100] = [255, 0, 0];
    const d3 = new ImageDoc(60, 40, { bg: [255, 255, 255], depth: 'gray', palette: gpal }), v3 = app.addDoc(d3); app.setFG([30, 160, 220]);
    app.setTool('paintbrush'); const pt3 = app.tool; pt3.down(v3, ev, { x: 5, y: 5 }, 0); pt3.move(v3, ev, { x: 50, y: 30 }, 0); pt3.up(v3, ev, { x: 50, y: 30 }, 0);
    assert(onlyPal(d3, gpal), 'edited grey palette');
    for (const vv of [v1, v2, v3]) { vv.win.close(true); app.removeView(vv); }
    app.setFG(fg0); app.setBG(bg0); app.activateView(v); WM.activate(v.win);
  });
  await ok('scan pages', async () => {
    const mk = f => { const im = new ImageData(8, 6); for (let i = 0; i < im.data.length; i += 4) im.data.set([...f(i >> 2), 255], i); return imageDataToBlob(im, 'image/png'); };
    const g = await scanDoc(await mk(i => [i * 5, i * 5, i * 5]), 'gray'); assert(g.depth === 'gray' && g.palette === PAL_GRAY && g.dirty, 'gray');
    const b = await scanDoc(await mk(i => i % 3 ? [0, 0, 0] : [255, 255, 255]), 'bw'); assert(b.depth === 1 && b.palette.length === 2, 'bw');
    const c = await scanDoc(await mk(i => [i * 5, 10, 200]), 'color'); assert(c.depth === 24 && !c.palette && c.w === 8 && c.h === 6, 'color');
    assert(CMD_LABEL.acquire && CMD_LABEL.scansource && scanToken().length === 32, 'menu/token');
    assert(SCAN_ERRORS.nofeeder && scanErrText(Object.assign(new Error('x'), { code: 'nofeeder' })) === T(SCAN_ERRORS.nofeeder), 'errors');
  });
  await ok('resolution (dpi) in files', async () => {
    const d = new ImageDoc(30, 20, { bg: [200, 100, 50], dpi: 300 });
    for (const e of ['png', 'jpg', 'bmp', 'pcx', 'tif']) {
      const b = await encodeDoc(d, e, 90), u8 = new Uint8Array(await b.arrayBuffer());
      assert(readDpi(u8) === 300, e + ' dpi ' + readDpi(u8));
      const back = await blobToImageData(b, 'x.' + e); assert(back.width === 30 && back.height === 20, e + ' still readable');
    }
    const p = new ImageDoc(30, 20, { bg: [255, 255, 255], depth: 1, palette: [[0, 0, 0], [255, 255, 255]], dpi: 600 });
    assert(readDpi(new Uint8Array(await (await encodeDoc(p, 'png', 90)).arrayBuffer())) === 600, 'paletted png');
    const twice = await patchDpi(await encodeDoc(d, 'png', 90), 'png', 150), t8 = new Uint8Array(await twice.arrayBuffer());
    assert(readDpi(t8) === 150 && String.fromCharCode(...t8).split('pHYs').length === 2, 'one pHYs only');
    assert(readDpi(new Uint8Array(await (await encodeDoc(new ImageDoc(4, 4), 'png', 90)).arrayBuffer())) === null, 'png without dpi');
    assert((await readImageFile(new File([await encodeDoc(d, 'jpg', 90)], 'x.jpg'))).dpi === 300, 'open keeps dpi');
  });
  await ok('page setup layout', async () => {
    const s = { ...PAGE_DEFAULTS, paper: 'a4', orient: 'portrait', ml: 10, mt: 10, mr: 10, mb: 10, center: true, scale: 100, fit: false, name: false };
    const d = new ImageDoc(1181, 591, { dpi: 300 });   // 10 × 5 cm
    let L = printLayout(d, s); const near = (a, b) => Math.abs(a - b) < 0.1;
    assert(near(L.w, 100) && near(L.h, 50) && near(L.x, 55) && near(L.y, 123.5) && !L.over, 'centered 100% ' + JSON.stringify(L));
    L = printLayout(d, { ...s, center: false, ml: 20, mt: 30, scale: 50 }); assert(near(L.x, 20) && near(L.y, 30) && near(L.w, 50), 'offset 50%');
    L = printLayout(d, { ...s, fit: true }); assert(near(L.w, 190) && near(L.h, 95) && near(L.x, 10), 'fit');
    L = printLayout(d, { ...s, orient: 'landscape', scale: 300 }); assert(L.pw === 297 && L.ph === 210 && L.over, 'landscape over');
    L = printLayout(new ImageDoc(144, 72), s); assert(near(L.w, 50.8) && near(L.dpi, 72), 'no dpi = 72');
    const wp = window.print; let printed = 0; window.print = () => { printed++; };
    try { await printDoc(d, { ...s, fit: true, name: true }); } finally { window.print = wp; }
    const pg = document.querySelector('#printarea .ppage'), im = pg && pg.querySelector('img');
    assert(printed === 1 && parseFloat(pg.style.width) === 210 && im && pg.querySelector('.pname'), 'print DOM');
    assert(/size: 210\.00mm 297\.00mm; margin: 0/.test(document.getElementById('printpage').textContent), 'page css');
    assert(CMD_LABEL.pagesetup, 'menu');
  });
  await ok('zoom', () => { v.zoomStep(1); v.zoomStep(1); v.setZoom(1 / 3); v.setZoom(1); });
  await ok('zoom fits window (PSP)', () => {
    const fit0 = app.prefs.autoFit; app.prefs.autoFit = true;
    const d = new ImageDoc(200, 120, { bg: [255, 255, 255] }), vz = app.addDoc(d); vz.setZoom(1); vz.fitWindow();
    const r1 = vz.win.rect(); vz.setZoom(2); const r2 = vz.win.rect();
    assert(r2.x === r1.x && r2.y === r1.y && r2.w - r1.w === 200 && r2.h - r1.h === 120, `grow ${JSON.stringify([r1, r2])}`);
    vz.setZoom(32); const r3 = vz.win.rect(), ws = app.ws;
    assert(r3.x === r1.x && r3.x + r3.w <= ws.clientWidth && r3.y + r3.h <= ws.clientHeight && r3.x + r3.w >= ws.clientWidth - 2, `cap ${JSON.stringify([r3, ws.clientWidth, ws.clientHeight])}`);
    vz.setZoom(1); const r4 = vz.win.rect(); assert(r4.w === r1.w && r4.h === r1.h, 'shrink');
    vz.win.close(true); app.removeView(vz); app.prefs.autoFit = fit0; app.activateView(v); WM.activate(v.win);
  });
  await ok('menus build', () => { for (let i = 0; i < MENUS.length; i++) { app.menu.openTop(i); } app.menu.closeAll(); });
  await ok('controls render', () => { for (const id of TOOL_ORDER) app.setTool(id); app.ctrlTab = 'paper'; app.setTool('paintbrush'); app.ctrlTab = 'tip'; app.renderControls(); });
  await ok('install', () => {
    const btn = app.tbBtns.find(x => x.cmd === 'install').b;
    assert(btn.parentNode.hidden === !app.installPrompt, 'install button hidden without prompt');
    assert(CMD_LABEL.install && app.cmd('install'), 'install command');
  });
  await ok('dock layout', () => {
    const d = app.dock;
    d.place('controls', { row: 0, newRow: true }); assert(app.prefs.dock.rows.length === 2 && app.prefs.dock.rows[0][0] === 'controls', 'new row');
    d.place('tools', { float: true }, 300, 300); assert(app.prefs.dock.float.tools && document.querySelector('.floatbar #toolpalette'), 'floating');
    d.floats.tools.o.onDock(); assert(!app.prefs.dock.float.tools && document.querySelector('#dock #toolpalette'), 'docked again');
    d.place('toolbar', { row: 0, index: 1 }); app.run('dock:one'); assert(app.prefs.dock.rows.length === 1 && app.prefs.dock.rows[0].length === 3, 'single row');
  });
  await ok('histogram', () => { app.prefs.show.histogram = true; app.applyPrefs(); app.drawHist(); });
  log('DONE fails=' + fails);
  document.title = 'SELFTEST fails=' + fails;
}

document.addEventListener('DOMContentLoaded', () => app.init());
