'use strict';
// ---------------------------------------------------------------- Farbpalette (rechts angedockt) und Farbdialog
class ColorPalette {
  constructor(el) {
    this.el = el;
    this.spec = h('canvas', { class: 'spectrum', width: 58, height: 132, 'data-hint': T('Linksklick: Vordergrundfarbe, Rechtsklick: Hintergrundfarbe|Left click: foreground color, right click: background color') });
    this.fgEl = h('div', { class: 'swatch fg', 'data-tip': T('Vordergrundfarbe|Foreground color'), 'data-hint': T('Klicken, um die Vordergrundfarbe zu wählen|Click to choose the foreground color') });
    this.bgEl = h('div', { class: 'swatch bg', 'data-tip': T('Hintergrundfarbe|Background color'), 'data-hint': T('Klicken, um die Hintergrundfarbe zu wählen|Click to choose the background color') });
    this.swap = h('button', { class: 'swapbtn', html: '<svg width="13" height="13" viewBox="0 0 13 13"><path d="M3 4v6h6" fill="none" stroke="#000" stroke-width="1.3"/><path d="M3 0.5L0 4.5h6z" fill="#000"/><path d="M12.5 10L8.5 7v6z" fill="#000"/></svg>', 'data-tip': T('Farben tauschen|Swap colors') });
    this.read = h('div', { class: 'readout' });
    this.cur = h('div', { class: 'curcol' });
    el.append(h('div', { class: 'cp-panel' }, this.spec),
      h('div', { class: 'cp-panel' }, h('div', { class: 'swatches' }, this.bgEl, this.fgEl, this.swap)),
      h('div', { class: 'cp-panel' }, this.read, this.cur));
    this.g = this.spec.getContext('2d', { willReadFrequently: true });
    this.drawSpectrum();
    const pick = e => {
      const r = this.spec.getBoundingClientRect(), x = clamp(Math.floor((e.clientX - r.left) * this.spec.width / r.width), 0, this.spec.width - 1), y = clamp(Math.floor((e.clientY - r.top) * this.spec.height / r.height), 0, this.spec.height - 1);
      const d = this.g.getImageData(x, y, 1, 1).data; return [d[0], d[1], d[2]];
    };
    this.spec.addEventListener('contextmenu', e => e.preventDefault());
    this.spec.addEventListener('pointerdown', e => { const c = pick(e); if (e.button === 2) app.setBG(c); else app.setFG(c); });
    this.spec.addEventListener('pointermove', e => this.showColor(pick(e)));
    this.spec.addEventListener('pointerleave', () => this.showColor(null));
    this.fgEl.addEventListener('click', () => this.choose(true));
    this.bgEl.addEventListener('click', () => this.choose(false));
    this.swap.addEventListener('click', () => app.swapColors());
    this.showColor(null); this.update();
  }
  // Farbtöne von oben (Rot) nach unten, Helligkeit von links (Schwarz) nach rechts (Weiß)
  drawSpectrum(pal) {
    const g = this.g, W = this.spec.width, H = this.spec.height;
    if (pal) {
      g.fillStyle = cssVar('--face', '#f0f0f0'); g.fillRect(0, 0, W, H);
      const cols = pal.length <= 16 ? 2 : pal.length <= 64 ? 4 : 8, cw = W / cols, rows = Math.ceil(pal.length / cols), rh = Math.min(16, H / rows);
      pal.forEach((c, i) => { g.fillStyle = cssColor(c); g.fillRect(Math.floor((i % cols) * cw), Math.floor(Math.floor(i / cols) * rh), Math.ceil(cw), Math.ceil(rh)); });
      return;
    }
    const img = g.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = hslToRgb(y / H, 1, 0.04 + 0.92 * x / (W - 1)), i = (y * W + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  showColor(c) {
    if (!c) { this.read.innerHTML = 'R: --<br>G: --<br>B: --'; this.cur.classList.add('none'); this.cur.style.background = ''; return; }
    this.cur.classList.remove('none'); this.cur.style.background = cssColor(c);
    this.read.innerHTML = `R: ${c[0]}<br>G: ${c[1]}<br>B: ${c[2]}`;
  }
  // Palettenbilder: Auswahl nur aus der Bildpalette, sonst der Farbdialog
  async choose(fg) {
    const d = app.doc, cur = fg ? app.fg : app.bg, title = fg ? T('Vordergrundfarbe|Foreground Color') : T('Hintergrundfarbe|Background Color');
    const c = d && d.paletteColor() ? await paletteColorDialog(d.palette, d.effColor(cur), title) : await colorDialog(cur, title);
    if (c) { if (fg) app.setFG(c); else app.setBG(c); }
  }
  update() {
    const d = app.doc, eff = c => d ? d.effColor(c) : c;
    this.fgEl.style.background = cssColor(eff(app.fg)); this.bgEl.style.background = cssColor(eff(app.bg));
    const pal = d && d.palette && d.depth !== 24 ? d.palette : null;
    if (pal !== this._pal) { this._pal = pal; this.drawSpectrum(pal); }
  }
}

function paletteColorDialog(pal, init, title) {
  let sel = Math.max(0, pal.findIndex(c => sameColor(c, init))), ov = null;
  const chip = h('span', { class: 'colorchip' }), info = h('span', {}), grid = h('div', { class: 'palpanel sunken', style: { height: 'auto', maxHeight: '330px' } });
  const sync = () => {
    grid.querySelectorAll('.palcell').forEach((c, i) => c.classList.toggle('sel', i === sel));
    chip.style.background = cssColor(pal[sel]); info.textContent = `${T('Eintrag|Index')} ${sel}: R ${pal[sel][0]}, G ${pal[sel][1]}, B ${pal[sel][2]}`;
  };
  pal.forEach((c, i) => {
    const cell = h('div', { class: 'palcell', style: { background: cssColor(c) }, 'data-tip': `${i}: R ${c[0]}, G ${c[1]}, B ${c[2]}` });
    cell.addEventListener('click', () => { sel = i; sync(); }); cell.addEventListener('dblclick', () => ov && ov.closeDialog('ok')); grid.append(cell);
  });
  sync();
  return dialog({ title, body: h('div', { class: 'vbox' }, grid, h('div', { class: 'hbox' }, chip, info)), init: o => { ov = o; },
    help: T('Dieses Bild hat eine Palette. Gemalt wird nur mit deren Farben. Für beliebige Farben erhöhen Sie zuerst die Farbtiefe (Colors > Increase Color Depth).|This image has a palette, so you can only paint with its colors. For any color, first increase the color depth (Colors > Increase Color Depth).') })
    .then(r => r === 'ok' ? pal[sel].slice() : null);
}

const BASIC_COLORS = ['#ff8080', '#ffff80', '#80ff80', '#00ff80', '#80ffff', '#0080ff', '#ff80c0', '#ff80ff', '#ff0000', '#ffff00', '#80ff00', '#00ff40', '#00ffff', '#0080c0', '#8080c0', '#ff00ff',
  '#804040', '#ff8040', '#00ff00', '#008080', '#004080', '#8080ff', '#800040', '#ff0080', '#800000', '#ff8000', '#008000', '#008040', '#0000ff', '#0000a0', '#800080', '#8000ff',
  '#400000', '#804000', '#004000', '#004040', '#000080', '#000040', '#400040', '#400080', '#000000', '#808000', '#808040', '#808080', '#408080', '#c0c0c0', '#400040', '#ffffff'];
function colorDialog(init, title) {
  let cur = init.slice(0, 3);
  let custom = []; try { custom = JSON.parse(localStorage.getItem('rp.custom') || '[]'); } catch (e) {}
  while (custom.length < 16) custom.push('#ffffff');
  let customSel = 0;
  const W = 175, H = 151;
  const box = h('canvas', { class: 'sunken', width: W, height: H, style: { cursor: 'crosshair' } });
  const bar = h('canvas', { class: 'sunken', width: 12, height: H, style: { cursor: 'ns-resize' } });
  const prev = h('div', { class: 'cd-prev sunken' }, h('div', { class: 'cd-new' }), h('div', { class: 'cd-old', style: { background: cssColor(init) } }));
  const vals = { hu: 0, sa: 0, lu: 0, r: 0, g: 0, b: 0, hex: '' };
  const fields = {};
  const mk = (k, l, max) => { const f = fNum(vals, k, l, 0, max, { slider: false, width: 46, onchange: () => fromFields(k) }); fields[k] = f; return f; };
  const hexF = fText(vals, 'hex', 'HTML:', { width: 70, onchange: v => { const c = fromHex(v); if (c) { cur = c; sync('hex'); } } });
  const grid = (cols, list, onpick) => h('div', { class: 'cd-grid' }, list.map((c, i) => h('div', { class: 'cd-sw raised', style: { background: c }, onclick: () => onpick(c, i) })));
  const basic = grid(8, BASIC_COLORS, c => { cur = fromHex(c); sync(); });
  let customGrid;
  const mkCustom = () => grid(8, custom, (c, i) => { customSel = i; cur = fromHex(c); sync(); });
  customGrid = mkCustom();
  const customWrap = h('div', {}, customGrid);
  const drawBox = () => {
    const g = box.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = hslToRgb(x / (W - 1), 1 - y / (H - 1), 0.5), i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    const [hh, s] = rgbToHsl(...cur), cx = hh * (W - 1), cy = (1 - s) * (H - 1);
    g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 7, cy); g.lineTo(cx - 3, cy); g.moveTo(cx + 3, cy); g.lineTo(cx + 7, cy); g.moveTo(cx, cy - 7); g.lineTo(cx, cy - 3); g.moveTo(cx, cy + 3); g.lineTo(cx, cy + 7); g.stroke();
  };
  const drawBar = () => {
    const g = bar.getContext('2d'), [hh, s, l] = rgbToHsl(...cur);
    for (let y = 0; y < H; y++) { g.fillStyle = cssColor(hslToRgb(hh, s, 1 - y / (H - 1))); g.fillRect(0, y, 12, 1); }
    g.fillStyle = '#000'; const y = (1 - l) * (H - 1); g.fillRect(0, y - 1, 12, 3); g.fillStyle = '#fff'; g.fillRect(0, y, 12, 1);
  };
  const sync = (from) => {
    const [hh, s, l] = rgbToHsl(...cur);
    vals.hu = Math.round(hh * 240) % 240; vals.sa = Math.round(s * 240); vals.lu = Math.round(l * 240); vals.r = cur[0]; vals.g = cur[1]; vals.b = cur[2]; vals.hex = toHex(cur);
    for (const k of ['hu', 'sa', 'lu', 'r', 'g', 'b']) if (k !== from) fields[k].input.value = vals[k];
    if (from !== 'hex') hexF.input.value = vals.hex;
    prev.firstChild.style.background = cssColor(cur); drawBox(); drawBar();
  };
  const fromFields = k => {
    if (k === 'r' || k === 'g' || k === 'b') cur = [vals.r, vals.g, vals.b];
    else cur = hslToRgb(vals.hu / 240, vals.sa / 240, vals.lu / 240);
    sync(k);
  };
  const drag = (el, fn) => el.addEventListener('pointerdown', e => {
    el.setPointerCapture(e.pointerId); const r = el.getBoundingClientRect();
    const mv = ev => fn(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1));
    mv(e); el.onpointermove = mv; el.onpointerup = () => { el.onpointermove = null; };
  });
  drag(box, (fx, fy) => { const l = rgbToHsl(...cur)[2]; cur = hslToRgb(fx, 1 - fy, l === 0 || l === 1 ? 0.5 : l); sync(); });
  drag(bar, (fx, fy) => { const [hh, s] = rgbToHsl(...cur); cur = hslToRgb(vals.sa ? hh : vals.hu / 240, s || vals.sa / 240, 1 - fy); sync(); });
  const addBtn = h('button', { class: 'btn raised wide', html: accHTML(T('Zu benutzerdefinierten Farben &hinzufügen|&Add to Custom Colors')), onclick: () => {
    custom[customSel] = toHex(cur); customSel = (customSel + 1) % 16; localStorage.setItem('rp.custom', JSON.stringify(custom));
    const n = mkCustom(); customWrap.replaceChild(n, customGrid); customGrid = n;
  } });
  const body = h('div', { class: 'hbox top' },
    h('div', { class: 'vbox' }, h('div', { html: accHTML(T('&Grundfarben:|&Basic colors:')) }), basic, h('div', { html: accHTML(T('&Benutzerdefinierte Farben:|&Custom colors:')) }), customWrap),
    h('div', { class: 'vbox' }, h('div', { class: 'hbox top' }, box, bar),
      h('div', { class: 'hbox top' }, h('div', { class: 'vbox' }, prev, h('div', { class: 'small' }, T('Neu / Alt|New / Old'))),
        h('div', { class: 'vbox' }, mk('hu', 'Farbton:|Hue:', 239), mk('sa', 'Sättigung:|Sat:', 240), mk('lu', 'Helligkeit:|Lum:', 240)),
        h('div', { class: 'vbox' }, mk('r', 'Rot:|Red:', 255), mk('g', 'Grün:|Green:', 255), mk('b', 'Blau:|Blue:', 255))),
      h('div', { class: 'hbox' }, hexF, addBtn)));
  sync();
  return dialog({ title: title || T('Farbe|Color'), body }).then(r => r === 'ok' ? cur : null);
}
