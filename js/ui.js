'use strict';
// ---------------------------------------------------------------- Win95-Bedienelemente
function accHTML(label) {
  const i = label.indexOf('&'); if (i < 0) return escapeHTML(label);
  return escapeHTML(label.slice(0, i)) + '<u>' + escapeHTML(label[i + 1]) + '</u>' + escapeHTML(label.slice(i + 2));
}
const accKey = label => { const i = label.indexOf('&'); return i >= 0 ? label[i + 1].toLowerCase() : null; };
const stripAcc = label => label.replace('&', '');

// ------------------------------------------------ Tooltips + Statuszeilen-Hinweise
const Tip = {
  el: null, timer: 0, cur: null,
  init() {
    this.el = h('div', { class: 'tip' }); document.body.append(this.el);
    document.addEventListener('pointerover', e => {
      const t = e.target.closest && e.target.closest('[data-tip],[data-hint]');
      if (t === this.cur) return; this.hide(); this.cur = t; if (!t) { app.hint(''); return; }
      if (t.dataset.hint) app.hint(t.dataset.hint);
      if (t.dataset.tip && app.prefs.tooltips) this.timer = setTimeout(() => this.show(t, e.clientX, e.clientY), 600);
    });
    document.addEventListener('pointerdown', () => this.hide(), true);
  },
  show(t, x, y) {
    this.el.textContent = t.dataset.tip; this.el.style.display = 'block';
    const r = t.getBoundingClientRect();
    this.el.style.left = Math.min(innerWidth - this.el.offsetWidth - 2, Math.max(2, r.left + 4)) + 'px';
    this.el.style.top = Math.min(innerHeight - 20, r.bottom + 4) + 'px';
  },
  hide() { clearTimeout(this.timer); if (this.el) this.el.style.display = 'none'; }
};

// ------------------------------------------------ Menüsystem
class MenuSystem {
  constructor(bar, menus, hooks) {
    this.bar = bar; this.menus = menus; this.hooks = hooks; this.stack = []; this.top = -1; this.items = [];
    this.lead = h('div', { class: 'mb-lead' }); bar.append(this.lead);
    menus.forEach((m, i) => {
      const el = h('div', { class: 'mb-item', html: accHTML(T(m.label)) });
      el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (this.top === i) this.closeAll(); else this.openTop(i); });
      el.addEventListener('pointerenter', () => { if (this.top >= 0 && this.top !== i) this.openTop(i); });
      bar.append(el); this.items.push(el);
    });
    document.addEventListener('pointerdown', e => { if (this.top >= 0 && !e.target.closest('.menu')) this.closeAll(); });
    window.addEventListener('blur', () => this.closeAll());
  }
  get isOpen() { return this.top >= 0; }
  vis(i) { return !this.hooks.visible || this.hooks.visible(this.menus[i]); }
  refreshBar() { this.menus.forEach((m, i) => { this.items[i].style.display = this.vis(i) ? '' : 'none'; }); if (this.top >= 0 && !this.vis(this.top)) this.closeAll(); }
  nextTop(dir) { const n = this.menus.length; let i = this.top; for (let k = 0; k < n; k++) { i = (i + dir + n) % n; if (this.vis(i)) return i; } return this.top; }
  openTop(i, kb) {
    this.closeAll(); this.top = i; this.items[i].classList.add('open');
    const r = this.items[i].getBoundingClientRect();
    this.openPopup(this.menus[i].items, r.left, r.bottom, 0);
    if (kb) this.select(0, this.firstEnabled(0, 0, 1));
  }
  openPopup(items, x, y, level, alignRight) {
    while (this.stack.length > level) this.stack.pop().el.remove();
    const list = (typeof items === 'function' ? items() : items).filter(Boolean);
    const el = h('div', { class: 'menu raised' }), rows = [];
    list.forEach((it, idx) => {
      if (it === '-') { el.append(h('div', { class: 'sep' })); rows.push(null); return; }
      const en = this.hooks.enabled(it), chk = this.hooks.checked(it);
      const lbl = typeof it.lbl === 'function' ? it.lbl() : T(it.label);
      const row = h('div', { class: 'mi' + (en ? '' : ' dis') },
        h('span', { class: 'check' }, chk ? (it.radio ? '●' : '✓') : ''), h('span', { class: 'lab', html: accHTML(lbl) }),
        it.sub ? h('span', { class: 'arrow' }, '▶') : h('span', { class: 'key' }, keyLabel(it.key || '')));
      row.addEventListener('pointerenter', () => { this.select(level, idx); if (it.sub && en) this.openSub(level, idx); else while (this.stack.length > level + 1) this.stack.pop().el.remove(); });
      row.addEventListener('pointerup', e => { if (e.button === 0) this.activate(level, idx); });
      row.addEventListener('pointerdown', e => e.preventDefault());
      el.append(row); rows.push(row);
    });
    document.body.append(el);
    const w = el.offsetWidth, hh = el.offsetHeight;
    let left = alignRight != null && x + w > innerWidth ? alignRight - w : x;
    el.style.left = Math.max(0, Math.min(innerWidth - w, left)) + 'px';
    el.style.top = Math.max(0, Math.min(innerHeight - hh, y)) + 'px';
    this.stack[level] = { el, list, rows, sel: -1 };
  }
  openSub(level, idx) {
    const L = this.stack[level], row = L.rows[idx], r = row.getBoundingClientRect();
    if (this.stack[level + 1] && this.stack[level + 1].from === idx) return;
    this.openPopup(L.list[idx].sub, r.right - 3, r.top - 3, level + 1, r.left + 3);
    this.stack[level + 1].from = idx;
  }
  select(level, idx) {
    const L = this.stack[level]; if (!L) return;
    L.rows.forEach((r, i) => r && r.classList.toggle('sel', i === idx)); L.sel = idx;
  }
  activate(level, idx) {
    const L = this.stack[level]; if (!L) return; const it = L.list[idx];
    if (!it || it === '-' || !this.hooks.enabled(it)) return;
    if (it.sub) { this.openSub(level, idx); this.select(level + 1, this.firstEnabled(level + 1, 0, 1)); return; }
    this.closeAll(); setTimeout(() => this.hooks.run(it), 0);
  }
  closeAll() {
    while (this.stack.length) this.stack.pop().el.remove();
    if (this.top >= 0) this.items[this.top].classList.remove('open'); this.top = -1;
  }
  firstEnabled(level, from, dir) {
    const L = this.stack[level]; if (!L) return -1; const n = L.list.length;
    for (let k = 0; k < n; k++) { const i = ((from + k * dir) % n + n) % n; const it = L.list[i]; if (it !== '-' && this.hooks.enabled(it)) return i; }
    return -1;
  }
  key(e) {
    if (e.key === 'Alt' || e.key === 'F10') { return false; }
    if (e.altKey && !e.ctrlKey && e.key.length === 1) {
      const k = e.key.toLowerCase(), i = this.menus.findIndex((m, j) => this.vis(j) && accKey(T(m.label)) === k);
      if (i >= 0) { this.openTop(i, true); return true; }
      return false;
    }
    if (this.top < 0) return false;
    const level = this.stack.length - 1, L = this.stack[level];
    switch (e.key) {
      case 'Escape': if (level > 0) { this.stack.pop().el.remove(); } else this.closeAll(); return true;
      case 'ArrowDown': this.select(level, this.firstEnabled(level, L.sel + 1, 1)); return true;
      case 'ArrowUp': this.select(level, this.firstEnabled(level, (L.sel < 0 ? 0 : L.sel) - 1, -1)); return true;
      case 'ArrowRight': {
        const it = L.list[L.sel];
        if (it && it.sub && this.hooks.enabled(it)) { this.openSub(level, L.sel); this.select(level + 1, this.firstEnabled(level + 1, 0, 1)); }
        else this.openTop(this.nextTop(1), true);
        return true;
      }
      case 'ArrowLeft': if (level > 0) this.stack.pop().el.remove(); else this.openTop(this.nextTop(-1), true); return true;
      case 'Enter': if (L.sel >= 0) this.activate(level, L.sel); return true;
    }
    if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      const i = L.list.findIndex(it => it !== '-' && accKey(typeof it.lbl === 'function' ? it.lbl() : T(it.label)) === k);
      if (i >= 0) { this.select(level, i); this.activate(level, i); }
      return true;
    }
    return false;
  }
  popupAt(items, x, y) { this.closeAll(); this.top = -2; this.items.forEach(i => i.classList.remove('open')); this.openPopup(items, x, y, 0); }
}

// ------------------------------------------------ Fenster (MDI-Kindfenster und Paletten)
const WM = {
  z: 10, pz: 5000, active: null, list: [],
  activate(w) {
    if (w.palette) { w.el.style.zIndex = ++this.pz; return; }
    if (this.active === w) { w.el.style.zIndex = Math.max(+w.el.style.zIndex || 0, this.z); return; }
    if (this.active) this.active.el.classList.remove('active');
    this.active = w; w.el.classList.add('active'); w.el.style.zIndex = ++this.z;
    if (w.onActivate) w.onActivate();
  },
  remove(w) { this.list = this.list.filter(x => x !== w); if (this.active === w) { this.active = null; const n = this.list.filter(x => !x.palette && !x.hidden).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0]; if (n) this.activate(n); else if (app) app.activateView(null); } }
};
class Win {
  constructor(o) {
    this.o = o; this.palette = !!o.palette; this.parent = o.parent;
    this.el = h('div', { class: 'win raised' + (o.palette ? ' palette' : '') + (o.cls ? ' ' + o.cls : '') });
    this.ttl = h('span', { class: 'tt' }, o.title || '');
    const btns = h('div', { class: 'tbtns' });
    const mkb = (glyph, fn, tip) => { const b = h('button', { class: 'tbtn raised', html: glyph, 'data-tip': tip }); b.addEventListener('pointerdown', e => e.stopPropagation()); b.addEventListener('click', e => { e.stopPropagation(); fn(); }); btns.append(b); return b; };
    if (o.minmax !== false && !o.palette) {
      mkb('<svg width="8" height="7"><rect x="1" y="5" width="6" height="2"/></svg>', () => this.minimize(), T('Minimieren|Minimize'));
      this.maxBtn = mkb('<svg width="9" height="9"><path d="M0 0h9v9H0z M1 2v6h7V2z" fill-rule="evenodd"/></svg>', () => this.toggleMax(), T('Maximieren|Maximize'));
    }
    if (o.closable !== false) mkb('<svg width="8" height="7"><path d="M0 0l8 7M8 0L0 7" stroke="#000" stroke-width="1.6"/></svg>', () => this.close(), T('Schließen|Close'));
    this.tbar = h('div', { class: 'titlebar' }, o.icon ? h('span', { class: 'ticon', html: iconSVG(o.icon, 14) }) : null, this.ttl, btns);
    this.body = h('div', { class: 'wbody' + (o.bodyClass ? ' ' + o.bodyClass : '') });
    this.el.append(this.tbar, this.body);
    this.parent.append(this.el);
    this.setRect(o.x || 0, o.y || 0, o.w || 200, o.h || 150);
    this.el.addEventListener('pointerdown', () => WM.activate(this), true);
    this.tbar.addEventListener('pointerdown', e => this.dragStart(e));
    this.tbar.addEventListener('dblclick', () => { if (this.o.onDock) { this.o.onDock(); return; } if (this.min) this.restore(); else if (!this.palette && o.minmax !== false) this.toggleMax(); });
    if (o.resizable !== false) this.initResize();
    WM.list.push(this); WM.activate(this);
  }
  setTitle(t) { this.ttl.textContent = t; }
  setRect(x, y, w, hh) { Object.assign(this.el.style, { left: Math.round(x) + 'px', top: Math.round(y) + 'px', width: Math.round(w) + 'px', height: this.o.autoHeight ? 'auto' : Math.round(hh) + 'px' }); if (this.o.onResize) this.o.onResize(); }
  rect() { return { x: this.el.offsetLeft, y: this.el.offsetTop, w: this.el.offsetWidth, h: this.el.offsetHeight }; }
  dragStart(e) {
    if (e.button !== 0 || this.max) return;
    e.preventDefault(); const r = this.rect(), sx = e.clientX, sy = e.clientY;
    const mv = ev => {
      let x = r.x + ev.clientX - sx, y = r.y + ev.clientY - sy;
      const pw = this.palette ? innerWidth : this.parent.clientWidth, ph = this.palette ? innerHeight : this.parent.clientHeight;
      x = clamp(x, 40 - r.w, pw - 40); y = clamp(y, 0, ph - 20);
      this.el.style.left = x + 'px'; this.el.style.top = y + 'px';
    };
    const up = ev => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (this.o.onMoved) this.o.onMoved(ev); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  initResize() {
    const edge = e => {
      if (e.target !== this.el || this.max || this.min) return '';
      const r = this.el.getBoundingClientRect(), m = 5; let s = '';
      if (e.clientY < r.top + m) s += 'n'; else if (e.clientY > r.bottom - m) s += 's';
      if (e.clientX < r.left + m) s += 'w'; else if (e.clientX > r.right - m) s += 'e';
      return s;
    };
    this.el.addEventListener('pointermove', e => { const s = edge(e); this.el.style.cursor = s ? s + '-resize' : ''; });
    this.el.addEventListener('pointerdown', e => {
      const s = edge(e); if (!s) return; e.preventDefault();
      const r = this.rect(), sx = e.clientX, sy = e.clientY, minW = this.o.minW || 120, minH = this.o.minH || 60;
      const mv = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy; let { x, y, w, h: hh } = r;
        if (s.includes('e')) w = Math.max(minW, r.w + dx); if (s.includes('s')) hh = Math.max(minH, r.h + dy);
        if (s.includes('w')) { w = Math.max(minW, r.w - dx); x = r.x + r.w - w; }
        if (s.includes('n')) { hh = Math.max(minH, r.h - dy); y = r.y + r.h - hh; }
        this.setRect(x, y, w, hh);
      };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
  }
  minimize() {
    if (this.min) return; if (this.max) this.toggleMax();
    this.prev = this.rect(); this.min = true; this.el.classList.add('minimized');
    const n = WM.list.filter(w => w.min && w !== this).length, per = Math.max(1, Math.floor(this.parent.clientWidth / 164));
    this.setRect((n % per) * 164, this.parent.clientHeight - 24 - Math.floor(n / per) * 24, 160, 24);
    if (this.o.onState) this.o.onState();
  }
  restore() { if (!this.min) return; this.min = false; this.el.classList.remove('minimized'); const p = this.prev; this.setRect(p.x, p.y, p.w, p.h); if (this.o.onState) this.o.onState(); }
  toggleMax() {
    if (this.min) this.restore();
    if (this.max) { this.max = false; this.el.classList.remove('maximized'); const p = this.prevMax; this.setRect(p.x, p.y, p.w, p.h); }
    else { this.prevMax = this.rect(); this.max = true; this.el.classList.add('maximized'); this.setRect(0, 0, this.parent.clientWidth, this.parent.clientHeight); }
    if (this.o.onState) this.o.onState();
  }
  fitParent() { if (this.max) this.setRect(0, 0, this.parent.clientWidth, this.parent.clientHeight); }
  close(force) { if (!force && this.o.onClose && this.o.onClose() === false) return; this.el.remove(); WM.remove(this); }
  show(v) { this.hidden = !v; this.el.style.display = v ? '' : 'none'; if (v) WM.activate(this); }
}

// ------------------------------------------------ Andockbereich für Leisten (verschiebbar, mehrere pro Zeile, frei schwebend)
class DockArea {
  // bars: { id: { title, content: HTMLElement, visible(): bool, hide() } }, layout: { rows: [[id...]...], float: { id: {x, y, w} } }
  constructor(el, bars, layout, hooks) {
    this.el = el; this.layout = layout; this.hooks = hooks || {}; this.bars = {}; this.floats = {}; this.rowEls = [];
    for (const id in bars) {
      const b = bars[id];
      const grip = h('div', { class: 'dock-grip', 'data-tip': T(b.title), 'data-hint': T('Ziehen, um die Leiste zu verschieben (in eine andere Zeile oder frei schwebend)|Drag to move the bar (to another row or floating)') });
      const wrap = h('div', { class: 'dock-bar' }, grip, b.content);
      grip.addEventListener('pointerdown', e => this.drag(id, e));
      grip.addEventListener('dblclick', () => this.place(id, { float: true }, wrap.getBoundingClientRect().left, wrap.getBoundingClientRect().bottom + 20));
      this.bars[id] = { ...b, grip, wrap };
    }
    this.normalize();
  }
  normalize() {
    const L = this.layout, seen = new Set();
    L.float = L.float || {};
    L.rows = (L.rows || []).map(r => r.filter(id => this.bars[id] && !seen.has(id) && seen.add(id)));
    for (const id of Object.keys(L.float)) { if (!this.bars[id] || seen.has(id)) delete L.float[id]; else seen.add(id); }
    for (const id in this.bars) if (!seen.has(id)) { if (!L.rows.length) L.rows.push([]); L.rows[L.rows.length - 1].push(id); }
    L.rows = L.rows.filter(r => r.length);
  }
  setLayout(layout) { this.layout = layout; this.normalize(); this.render(); this.save(); }
  render() {
    const L = this.layout; this.el.innerHTML = ''; this.rowEls = [];
    L.rows.forEach((row, ri) => {
      if (!row.some(id => this.bars[id].visible())) { row.forEach(id => { this.bars[id].wrap.remove(); }); return; }
      const rEl = h('div', { class: 'dock-row' }); rEl.dataset.row = ri;
      for (const id of row) {
        const b = this.bars[id];
        if (b.content.parentNode !== b.wrap) b.wrap.append(b.content);
        b.wrap.style.display = b.visible() ? '' : 'none'; rEl.append(b.wrap);
      }
      this.el.append(rEl); this.rowEls.push(rEl);
    });
    for (const id in this.bars) {
      const b = this.bars[id], f = L.float[id];
      if (f) {
        let w = this.floats[id];
        if (!w || !w.el.isConnected) w = this.floats[id] = this.makeFloat(id, f);
        if (b.content.parentNode !== w.body) w.body.append(b.content);
        const vis = b.visible(); if (vis === !!w.hidden) w.show(vis);
      } else if (this.floats[id]) { this.floats[id].close(true); delete this.floats[id]; }
    }
    this.el.style.display = this.rowEls.length ? '' : 'none';
    if (this.hooks.layout) this.hooks.layout();
  }
  makeFloat(id, f) {
    const b = this.bars[id];
    const w = new Win({ palette: true, parent: document.body, title: T(b.title), cls: 'floatbar', autoHeight: true, minW: 40,
      x: clamp(f.x, 0, innerWidth - 60), y: clamp(f.y, 0, innerHeight - 30), w: f.w || 100, h: 50,
      onClose: () => { b.hide(); return false; },
      onDock: () => this.place(id, { row: 0, index: (this.layout.rows[0] || []).length }),
      onMoved: ev => this.floatMoved(id, ev),
      onResize: () => { const fw = this.floats[id]; if (fw && this.layout.float[id]) { this.layout.float[id].w = fw.el.offsetWidth; this.save(); } } });
    if (!f.w) w.el.style.width = 'auto';
    return w;
  }
  floatMoved(id, ev) {
    const t = ev ? this.target(id, ev.clientX, ev.clientY) : { float: true };
    if (!t.float) { this.place(id, t); return; }
    const w = this.floats[id], f = this.layout.float[id]; if (!w || !f) return;
    f.x = w.el.offsetLeft; f.y = w.el.offsetTop; this.save();
  }
  // Wohin würde die Leiste bei (x, y) fallen?
  target(id, x, y) {
    const L = this.layout, rows = this.rowEls, dr = this.el.getBoundingClientRect();
    if (!rows.length) {
      const top = dr.top; return y >= top - 10 && y <= top + 28 ? { row: 0, newRow: true, line: [dr.left, top, innerWidth, 2] } : { float: true };
    }
    const first = rows[0].getBoundingClientRect(), last = rows[rows.length - 1].getBoundingClientRect();
    if (y < first.top - 10 || y > last.bottom + 14) return { float: true };
    if (y < first.top + 3) return { row: +rows[0].dataset.row, newRow: true, line: [first.left, first.top - 1, first.width, 2] };
    if (y > last.bottom - 3) return { row: +rows[rows.length - 1].dataset.row + 1, newRow: true, line: [last.left, last.bottom - 1, last.width, 2] };
    for (const rEl of rows) {
      const r = rEl.getBoundingClientRect(); if (y > r.bottom) continue;
      const ri = +rEl.dataset.row, ids = L.rows[ri].filter(b => b !== id && this.bars[b].visible());
      let idx = ids.length, mx = null;
      for (let j = 0; j < ids.length; j++) { const br = this.bars[ids[j]].wrap.getBoundingClientRect(); if (x < br.left + br.width / 2) { idx = j; mx = br.left - 2; break; } mx = br.right + 1; }
      if (mx == null) mx = r.left + 2;
      const all = L.rows[ri].filter(b => b !== id), index = idx < ids.length ? all.indexOf(ids[idx]) : all.length;
      return { row: ri, index, line: [mx, r.top + 2, 2, r.height - 4] };
    }
    return { float: true };
  }
  drag(id, e) {
    if (e.button !== 0) return; e.preventDefault(); Tip.hide();
    const b = this.bars[id], src = b.wrap.getBoundingClientRect(), ox = e.clientX - src.left, oy = e.clientY - src.top;
    const ghost = h('div', { class: 'dock-ghost' }), marker = h('div', { class: 'dock-marker' });
    document.body.append(ghost, marker); document.body.classList.add('dragging-bar');
    const mv = ev => {
      const t = this.target(id, ev.clientX, ev.clientY);
      Object.assign(ghost.style, { left: ev.clientX - ox + 'px', top: ev.clientY - oy + 'px', width: src.width + 'px', height: src.height + 'px' });
      ghost.classList.toggle('floating', !!t.float);
      if (t.line) { const [lx, ly, lw, lh] = t.line; Object.assign(marker.style, { display: 'block', left: lx + 'px', top: ly + 'px', width: lw + 'px', height: lh + 'px' }); }
      else marker.style.display = 'none';
    };
    const up = ev => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      ghost.remove(); marker.remove(); document.body.classList.remove('dragging-bar');
      if (Math.abs(ev.clientX - e.clientX) < 3 && Math.abs(ev.clientY - e.clientY) < 3) return;
      this.place(id, this.target(id, ev.clientX, ev.clientY), ev.clientX - ox, ev.clientY - oy);
    };
    mv(e); addEventListener('pointermove', mv); addEventListener('pointerup', up);
  }
  place(id, t, fx, fy) {
    const L = this.layout, wasFloat = L.float[id];
    L.rows = L.rows.map(r => r.filter(x => x !== id)); delete L.float[id];
    if (t.float) L.float[id] = { x: Math.round(clamp(fx ?? 100, 0, innerWidth - 60)), y: Math.round(clamp(fy ?? 100, 0, innerHeight - 30)), w: wasFloat ? wasFloat.w : 0 };
    else if (t.newRow) L.rows.splice(t.row, 0, [id]);
    else { if (!L.rows[t.row]) L.rows[t.row] = []; L.rows[t.row].splice(clamp(t.index, 0, L.rows[t.row].length), 0, id); }
    L.rows = L.rows.filter(r => r.length);
    this.render(); this.save();
  }
  save() { if (this.hooks.save) this.hooks.save(this.layout); }
}

// ------------------------------------------------ Modale Dialoge
let modalDepth = 0;
function dialog(o) {
  return new Promise(resolve => {
    modalDepth++; Tip.hide();
    const overlay = h('div', { class: 'modal' });
    const win = h('div', { class: 'win dialog active raised' });
    const close = id => {
      if (id === 'ok' && o.onOK && o.onOK() === false) return;
      if (id !== 'ok' && o.onCancel) o.onCancel(id);
      overlay.remove(); modalDepth--; resolve(id);
    };
    const tb = h('div', { class: 'titlebar' }, h('span', { class: 'tt' }, o.title || ''),
      h('div', { class: 'tbtns' }, h('button', { class: 'tbtn raised', html: '<svg width="8" height="7"><path d="M0 0l8 7M8 0L0 7" stroke="#000" stroke-width="1.6"/></svg>', onclick: () => close('cancel') })));
    const body = h('div', { class: 'dlg-body' }, o.body);
    const btnDefs = o.buttons || [{ id: 'ok', label: 'OK' }, { id: 'cancel', label: T('Abbrechen|Cancel') }];
    const btns = h('div', { class: 'dlg-buttons' + (o.vertical ? ' vertical' : '') });
    let defBtn = null;
    for (const b of btnDefs) {
      const el = h('button', { class: 'btn raised' + (b.def || b.id === 'ok' ? ' default' : ''), html: accHTML(b.label) });
      el.addEventListener('click', () => b.fn ? b.fn() : close(b.id));
      if (b.def || (b.id === 'ok' && !defBtn)) defBtn = el;
      btns.append(el);
    }
    if (o.help) btns.append(h('button', { class: 'btn raised', html: accHTML(T('&Hilfe|&Help')), onclick: () => msgbox(o.help, { title: o.title }) }));
    if (o.extra) btns.prepend(...[].concat(o.extra));
    win.append(tb, o.side ? h('div', { class: 'dlg-row' }, body, btns) : h('div', {}, body, btns));
    if (o.side) btns.classList.add('vertical');
    overlay.append(win); document.body.append(overlay);
    if (o.width) win.style.width = o.width + 'px';
    win.style.left = Math.max(0, (innerWidth - win.offsetWidth) / 2) + 'px';
    win.style.top = Math.max(0, (innerHeight - win.offsetHeight) / 2.5) + 'px';
    tb.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return; e.preventDefault();
      const sx = e.clientX - win.offsetLeft, sy = e.clientY - win.offsetTop;
      const mv = ev => { win.style.left = clamp(ev.clientX - sx, -win.offsetWidth + 60, innerWidth - 60) + 'px'; win.style.top = clamp(ev.clientY - sy, 0, innerHeight - 30) + 'px'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    overlay.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close('cancel'); }
      else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'SELECT') {
        e.preventDefault(); if (e.target.tagName === 'INPUT') e.target.dispatchEvent(new Event('change', { bubbles: true }));
        const b = defBtn || win.querySelector('.btn.default') || btns.querySelector('button'); if (b) b.click();
      }
    });
    overlay.closeDialog = close;
    const first = o.focus || win.querySelector('.dlg-body input:not([type=checkbox]):not([type=radio]):not([type=range]), .dlg-body textarea, .dlg-body select');
    setTimeout(() => { const f = first || defBtn || win.querySelector('button.btn'); if (f) f.focus(); if (first && first.select) first.select(); }, 0);
    if (o.init) o.init(overlay);
  });
}
async function msgbox(text, o = {}) {
  const icon = o.icon || 'info', glyph = { info: 'i', warn: '!', error: '×', question: '?' }[icon];
  const body = h('div', { class: 'msg' }, h('div', { class: 'msg-icon ' + icon }, glyph), h('div', { class: 'msg-text' }, String(text)));
  const buttons = (o.buttons || ['ok']).map((id, i) => ({ id, def: i === 0,
    label: { ok: 'OK', cancel: T('Abbrechen|Cancel'), yes: T('&Ja|&Yes'), no: T('&Nein|&No') }[id] || id }));
  return dialog({ title: o.title || 'RetroPaint', body, buttons, width: o.width });
}
const confirmBox = async (text, title) => (await msgbox(text, { title, icon: 'question', buttons: ['yes', 'no'] })) === 'yes';

// ------------------------------------------------ Formularfelder (gebunden an ein Objekt)
function spinInput(getV, setV, min, max, step, width) {
  const inp = h('input', { type: 'text', class: 'inp sunken spin-inp', inputmode: 'decimal', style: { width: (width || 52) + 'px' } });
  const btn = (dir, path) => {
    const b = h('button', { class: 'spin-btn', tabindex: -1, html: `<svg width="7" height="4" viewBox="0 0 7 4"><path d="${path}"/></svg>` });
    let t1 = 0, t2 = 0; const stop = () => { clearTimeout(t1); clearInterval(t2); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); bump(dir); t1 = setTimeout(() => { t2 = setInterval(() => bump(dir), 60); }, 400); });
    b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop);
    return b;
  };
  const bump = d => { let v = parseFloat(inp.value); if (isNaN(v)) v = getV(); setV(clamp(+(v + d * step).toFixed(4), min, max)); };
  inp.addEventListener('keydown', e => { if (e.key === 'ArrowUp') { e.preventDefault(); bump(1); } else if (e.key === 'ArrowDown') { e.preventDefault(); bump(-1); } });
  const wrap = h('span', { class: 'spin' }, inp, h('span', { class: 'spin-btns' }, btn(1, 'M3.5 0L7 4H0z'), btn(-1, 'M0 0h7L3.5 4z')));
  return { wrap, inp };
}
function fNum(obj, key, label, min, max, o = {}) {
  const step = o.step || 1;
  let rng = null, sp;
  const set = (v, from) => {
    v = +v; if (isNaN(v)) return; v = clamp(v, min, max); if (step >= 1) v = Math.round(v);
    obj[key] = v; if (from !== sp.inp) sp.inp.value = v; if (rng && from !== rng) rng.value = v; if (o.onchange) o.onchange(v);
  };
  sp = spinInput(() => obj[key], v => set(v), min, max, step, o.width);
  const inp = sp.inp; inp.value = obj[key];
  inp.addEventListener('input', () => { const v = +inp.value; if (inp.value !== '' && !isNaN(v) && v >= min && v <= max) set(v, inp); });
  inp.addEventListener('change', () => set(inp.value === '' || isNaN(+inp.value) ? obj[key] : inp.value));
  if (o.slider) { rng = h('input', { type: 'range', class: 'rng', min, max, step, value: obj[key] }); rng.addEventListener('input', () => set(rng.value, rng)); }
  const lab = label != null ? h('span', { class: 'flabel', html: accHTML(T(label)) }) : null;
  const row = o.stack ? h('label', { class: 'fstack' + (o.cls ? ' ' + o.cls : '') }, lab, h('span', { class: 'hbox' }, sp.wrap, o.suffix ? h('span', { class: 'suffix' }, o.suffix) : null, rng))
    : h('label', { class: 'frow' + (o.cls ? ' ' + o.cls : '') }, lab, sp.wrap, o.suffix ? h('span', { class: 'suffix' }, o.suffix) : null, rng);
  row.setValue = v => set(v); row.input = inp;
  return row;
}
function fSelect(obj, key, label, options, onchange, o = {}) {
  const sel = h('select', { class: 'inp sunken' + (o.wide ? ' wide' : '') });
  for (const [v, l] of options) sel.append(h('option', { value: String(v) }, T(String(l))));
  const vmap = new Map(options.map(([v]) => [String(v), v]));
  sel.value = String(obj[key]);
  sel.addEventListener('change', () => { obj[key] = vmap.has(sel.value) ? vmap.get(sel.value) : sel.value; if (onchange) onchange(obj[key]); });
  const row = h('label', { class: 'frow' }, label != null ? h('span', { class: 'flabel', html: accHTML(T(label)) }) : null, sel);
  row.select = sel; return row;
}
function fCheck(obj, key, label, onchange) {
  const cb = h('input', { type: 'checkbox', class: 'chk', checked: !!obj[key] });
  cb.addEventListener('change', () => { obj[key] = cb.checked; if (onchange) onchange(cb.checked); });
  const row = h('label', { class: 'fcheck' }, cb, h('span', { html: accHTML(T(label)) }));
  row.input = cb; return row;
}
let _radioSeq = 0;
function fRadio(obj, key, options, onchange, o = {}) {
  const name = 'r' + (++_radioSeq), box = h('div', { class: 'fradio' + (o.row ? ' row' : '') });
  for (const [v, l, dis] of options) {
    const rb = h('input', { type: 'radio', class: 'chk', name, checked: obj[key] === v, disabled: !!dis });
    rb.addEventListener('change', () => { if (rb.checked) { obj[key] = v; if (onchange) onchange(v); } });
    box.append(h('label', { class: 'fcheck' + (dis ? ' dis' : '') }, rb, h('span', { html: accHTML(T(String(l))) })));
  }
  return box;
}
function fText(obj, key, label, o = {}) {
  const inp = h('input', { type: 'text', class: 'inp sunken', value: obj[key] ?? '', style: { width: (o.width || 120) + 'px' } });
  inp.addEventListener('input', () => { obj[key] = inp.value; if (o.onchange) o.onchange(inp.value); });
  const row = h('label', { class: 'frow' }, label != null ? h('span', { class: 'flabel', html: accHTML(T(label)) }) : null, inp);
  row.input = inp; return row;
}
const fGroup = (title, ...kids) => h('fieldset', { class: 'group' }, title ? h('legend', {}, T(title)) : null, ...kids);
const fRow = (...kids) => h('div', { class: 'hbox' }, ...kids);
const fCol = (...kids) => h('div', { class: 'vbox' }, ...kids);
// Felder aus einem Parameter-Schema erzeugen (Filter/Verformungen)
function fSchema(params, schema, onchange, opt = {}) {
  return schema.map(s => s.t === 'select' ? (opt.stack ? h('label', { class: 'fstack' }, h('span', { html: accHTML(T(s.l)) }), fSelect(params, s.k, null, s.o, onchange).select) : fSelect(params, s.k, s.l, s.o, onchange))
    : s.t === 'check' ? fCheck(params, s.k, s.l, onchange)
      : fNum(params, s.k, s.l, s.min, s.max, { step: s.step || 1, onchange, stack: opt.stack, slider: opt.slider, width: opt.width }));
}
function schemaDefaults(schema) { const p = {}; for (const s of schema || []) p[s.k] = s.def; return p; }
