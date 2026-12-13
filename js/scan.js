'use strict';
// ---------------------------------------------------------------- Scannen über den lokalen Scan-Helfer (scan-helper/retropaint-scan)
// Der Helfer wird über einen retropaint-scan://-Link gestartet, ruft NAPS2 oder scanimage auf
// und liefert die Seiten über http://127.0.0.1:47815 zurück. Jede Anfrage trägt einen zufälligen Schlüssel.
const SCAN_PORT = 47815, SCAN_URL = `http://127.0.0.1:${SCAN_PORT}/`;
const SCAN_HELPER_PAGE = 'https://github.com/Al-Nafuur/retropaint/tree/main/scan-helper';
const SCAN_INSTALL_CMD = 'curl -fsSL https://al-nafuur.github.io/retropaint/scan-helper/install.sh | sh';
const SCAN_DEFAULTS = { backend: '', driver: 'sane', device: '', deviceName: '', source: 'glass', mode: 'color', dpi: 300, size: 'max' };
const SCAN_DPI = [75, 100, 150, 200, 300, 400, 600];
const SCAN_ERRORS = {
  nofeeder: 'Dieser Scanner hat keinen Einzug.|This scanner has no document feeder.',
  noduplex: 'Dieser Scanner kann nicht beidseitig scannen.|This scanner cannot scan both sides.',
  'mode-color': 'Dieser Scanner kann nicht in Farbe scannen.|This scanner cannot scan in color.',
  'mode-gray': 'Dieser Scanner kann nicht in Graustufen scannen.|This scanner cannot scan in greyscale.',
  'mode-bw': 'Dieser Scanner kann nicht in Schwarzweiß scannen.|This scanner cannot scan in black and white.',
  nopage: 'Der Scanner hat keine Seite geliefert. Liegt eine Vorlage im Einzug?|The scanner did not deliver a page. Is there paper in the feeder?',
  busy: 'Der Scanner ist gerade beschäftigt.|The scanner is busy.',
  cancelled: 'Der Scan wurde abgebrochen.|The scan was cancelled.',
  notinstalled: 'Dieses Scanprogramm ist nicht installiert.|This scan program is not installed.',
  origin: 'Der Scan-Helfer nimmt von dieser Adresse keine Aufträge an.|The scan helper does not accept requests from this address.',
};
let scanSeq = 0, scanRunning = false;
const scanDevCache = {};

function scanToken() {
  let t = localStorage.getItem('rp.scanToken');
  if (!t) { t = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('rp.scanToken', t); }
  return t;
}
const scanSettings = () => ({ ...SCAN_DEFAULTS, ...(app.prefs.scan || {}) });
function saveScanSettings(v) { app.prefs.scan = { ...v }; app.savePrefs(); }
function scanErrText(e) {
  if (e.name === 'TypeError') return T('Keine Verbindung zum Scan-Helfer.|No connection to the scan helper.');
  return SCAN_ERRORS[e.code] ? T(SCAN_ERRORS[e.code]) : e.message;
}

async function scanFetch(path, params = {}, o = {}) {
  const q = new URLSearchParams({ token: scanToken(), ...params }), ctl = new AbortController();
  const timer = o.timeout ? setTimeout(() => ctl.abort(), o.timeout) : 0;
  try {
    const r = await fetch(SCAN_URL + path + '?' + q, { signal: ctl.signal, cache: 'no-store' });
    if (o.blob && r.ok) return await r.blob();
    const j = await r.json().catch(() => ({ error: r.statusText }));
    if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { code: j.code, detail: j.detail });
    return j;
  } finally { clearTimeout(timer); }
}

// Helfer über seinen Link starten. Chromium reicht den Link ans System weiter und bleibt auf der Seite;
// Firefox bekommt einen unsichtbaren Rahmen, damit ein unbekannter Link nie die Seite ersetzt.
function launchScanHelper() {
  const url = 'retropaint-scan://start?token=' + scanToken();
  if (navigator.userAgentData) { app.allowUnload = true; location.href = url; setTimeout(() => { app.allowUnload = false; }, 1500); }
  else { const f = h('iframe', { src: url, style: 'display:none' }); document.body.append(f); setTimeout(() => f.remove(), 10000); }
}

// Verbindung herstellen; startet den Helfer bei Bedarf. Liefert die Helfer-Info oder null.
async function scanConnect() {
  try { return await scanFetch('info', {}, { timeout: 60000 }); }
  catch (e) {
    if (e.code === 'origin') { msgbox(scanErrText(e), { icon: 'error' }); return null; }
    if (e.code !== 'token' && e.name !== 'TypeError' && e.name !== 'AbortError') throw e;
  }
  let ov = null, closedBy = null, info = null;
  const wait = dialog({ title: T('Scan-Helfer|Scan Helper'), width: 430,
    body: h('div', { class: 'msg' }, h('div', { class: 'msg-icon info' }, 'i'), h('div', { class: 'msg-text' },
      T('Der Scan-Helfer wird gestartet …\n\nFragt der Browser, ob er „retropaint-scan“ öffnen darf, bestätigen Sie bitte.|Starting the scan helper …\n\nIf the browser asks whether it may open “retropaint-scan”, please confirm.'))),
    buttons: [{ id: 'again', label: T('&Erneut starten|Start &again'), fn: () => launchScanHelper() }, { id: 'cancel', label: T('Abbrechen|Cancel'), def: true }],
    init: o => { ov = o; } });
  wait.then(id => { closedBy = id; });
  launchScanHelper();
  for (const t0 = Date.now(); !closedBy && Date.now() - t0 < 45000;) {
    await sleep(700);
    try { info = await scanFetch('info', {}, { timeout: 3000 }); break; } catch (e) { if (e.code === 'origin') break; }
  }
  if (!closedBy) ov.closeDialog('done');
  if (info || closedBy === 'cancel') return info;
  await scanHelperMissing();
  return null;
}

async function scanHelperMissing() {
  const cmd = h('input', { type: 'text', class: 'inp sunken', readonly: true, value: SCAN_INSTALL_CMD, style: { width: '100%', boxSizing: 'border-box' } });
  const copy = async () => {
    cmd.focus(); cmd.select();
    try { await navigator.clipboard.writeText(SCAN_INSTALL_CMD); } catch (e) { document.execCommand('copy'); }
    app.hint(T('Befehl in die Zwischenablage kopiert.|Command copied to the clipboard.'));
  };
  const body = h('div', { class: 'vbox', style: { maxWidth: '480px' } },
    h('div', {}, T('RetroPaint erreicht den Scan-Helfer nicht.|RetroPaint cannot reach the scan helper.')),
    h('div', {}, T('Zum Scannen braucht RetroPaint ein kleines Hilfsprogramm, das NAPS2 oder scanimage aufruft. Installieren Sie es einmalig im Terminal:|To scan, RetroPaint needs a small helper program that runs NAPS2 or scanimage. Install it once in a terminal:')),
    cmd,
    h('div', {}, T('Ist der Helfer schon installiert, bestätigen Sie die Rückfrage des Browsers zum Öffnen von „retropaint-scan“ und erlauben Sie den Zugriff auf Geräte im lokalen Netzwerk. Wählen Sie dann erneut File > Acquire.|If the helper is already installed, confirm the browser’s question about opening “retropaint-scan” and allow access to devices on your local network. Then choose File > Acquire again.')),
    h('a', { href: SCAN_HELPER_PAGE, target: '_blank', rel: 'noopener' }, T('Mehr über den Scan-Helfer|More about the scan helper')));
  await dialog({ title: T('Scan-Helfer nicht gefunden|Scan Helper Not Found'), body,
    buttons: [{ id: 'copy', label: T('Befehl &kopieren|&Copy Command'), fn: copy }, { id: 'ok', label: 'OK' }] });
}

// Scanprogramm und Scanner wählen (wie „Select Source“ bei TWAIN). Ändert v nur bei OK.
async function dlgScanSource(info, v) {
  const w = { ...v };
  if (!info.backends[w.backend]) w.backend = info.backends.naps2 ? 'naps2' : 'scanimage';
  const backends = [['naps2', 'NAPS2'], ['scanimage', 'scanimage (SANE)']].map(([b, l]) => [b, l + (info.backends[b] ? '' : T(' – nicht installiert| – not installed')), !info.backends[b]]);
  const list = h('select', { class: 'inp sunken listbox scanlist', size: 6 }), status = h('span', { class: 'small' });
  let devs = [], seq = 0, ov = null;
  const fill = () => {
    list.replaceChildren(...devs.map(d => h('option', { value: d.id }, d.name)));
    if (devs.length) list.selectedIndex = Math.max(0, devs.findIndex(d => d.id === w.device));
  };
  const found = () => devs.length ? T(`${devs.length} Scanner gefunden.|${devs.length} scanner(s) found.`) : T('Kein Scanner gefunden. Ist er eingeschaltet und angeschlossen?|No scanner found. Is it switched on and connected?');
  const searchBtn = h('button', { class: 'btn raised', html: accHTML(T('&Suchen|&Search')) });
  const search = async force => {
    const key = w.backend + ':' + w.driver, my = ++seq;
    if (!force && scanDevCache[key]) { devs = scanDevCache[key]; fill(); status.textContent = found(); return; }
    devs = []; fill(); status.textContent = T('Suche Scanner …|Searching for scanners …'); searchBtn.disabled = true;
    try { const r = await scanFetch('devices', { backend: w.backend, driver: w.driver }); if (my !== seq) return; devs = scanDevCache[key] = r.devices; fill(); status.textContent = found(); }
    catch (e) { if (my === seq) status.textContent = scanErrText(e); }
    finally { if (my === seq) searchBtn.disabled = false; }
  };
  searchBtn.addEventListener('click', e => { e.preventDefault(); search(true); });
  list.addEventListener('dblclick', () => ov && ov.closeDialog('ok'));
  const drv = fSelect(w, 'driver', 'NAPS2-&Treiber:|NAPS2 &driver:', [['sane', 'SANE'], ['escl', 'eSCL (Netzwerk, Suche dauert lange)|eSCL (network, slow search)']], () => search());
  const syncDrv = () => { drv.style.display = w.backend === 'naps2' ? '' : 'none'; };
  const body = h('div', { class: 'vbox' },
    fGroup('Scanprogramm|Scan program', fRadio(w, 'backend', backends, () => { syncDrv(); search(); }), drv),
    fGroup('Scanner|Scanner', list, h('div', { class: 'hbox' }, searchBtn, status)));
  syncDrv();
  const r = await dialog({ title: T('Quelle auswählen|Select Source'), body, width: 460, init: o => { ov = o; search(); },
    onOK: () => {
      const d = devs[list.selectedIndex];
      if (!d) { status.textContent = T('Bitte wählen Sie einen Scanner aus.|Please select a scanner.'); return false; }
      w.device = d.id; w.deviceName = d.name;
    },
    help: T('Wählen Sie, welches Programm scannt, und den Scanner. NAPS2 wird bevorzugt; scanimage (aus dem Paket sane-utils) dient als Ersatz. Die Suche dauert mit NAPS2 etwa 10 Sekunden.\n\nTipp: Gibt es in NAPS2 ein Profil für den Scanner, benutzt RetroPaint es automatisch, und der Scan beginnt sofort statt nach etwa 10 Sekunden. Ein Profil legen Sie einmalig in NAPS2 unter „Profile“ an. Die Einstellungen im Acquire-Dialog haben Vorrang; Helligkeit, Kontrast und Ausrichtung kommen aus dem Profil.|Choose the program that scans and the scanner. NAPS2 is preferred; scanimage (from the sane-utils package) is the fallback. With NAPS2 the search takes about 10 seconds.\n\nTip: if NAPS2 has a profile for the scanner, RetroPaint uses it automatically and the scan starts at once instead of after about 10 seconds. Create a profile once in NAPS2 under “Profiles”. The settings in the Acquire dialog take precedence; brightness, contrast and alignment come from the profile.') });
  if (r !== 'ok') return false;
  Object.assign(v, w); return true;
}

async function dlgSelectSource() {
  const info = await scanConnect(); if (!info) return;
  const v = scanSettings();
  if (await dlgScanSource(info, v)) saveScanSettings(v);
}

// Gescannte Seite als neues Bild: Graustufen- und Schwarzweiß-Scans bekommen die passende Farbtiefe
async function scanDoc(blob, mode, dpi) {
  const img = await blobToImageData(blob, 'scan.png');
  let depth = 24, palette = null;
  if (mode === 'bw') { const p = exactPalette(img.data, 2); if (p && p.every(c => (c[0] === 0 || c[0] === 255) && c[1] === c[0] && c[2] === c[0])) { depth = 1; palette = [[0, 0, 0], [255, 255, 255]]; } }
  else if (mode === 'gray' && isGrayImage(img)) { depth = 'gray'; palette = PAL_GRAY; }
  const doc = new ImageDoc(img.width, img.height, { img, name: T('Scan|Scan') + (++scanSeq), depth, palette, dpi });
  doc.dirty = true;
  return doc;
}

async function dlgAcquire() {
  if (scanRunning) return;
  const info = await scanConnect(); if (!info) return;
  const v = scanSettings();
  if (!v.device || !info.backends[v.backend]) { if (!await dlgScanSource(info, v)) return; saveScanSettings(v); }
  const src = h('span', { class: 'scan-src sunken' }), status = h('div', { class: 'small scan-status' }, ' ');
  const showSrc = () => { src.textContent = `${v.deviceName} – ${v.backend === 'naps2' ? 'NAPS2' : 'scanimage'}`; src.title = src.textContent; };
  showSrc();
  let ov = null, closed = false;
  const srcBtn = h('button', { class: 'btn raised', html: accHTML(T('&Quelle...|S&ource...')) });
  srcBtn.addEventListener('click', async e => { e.preventDefault(); if (!scanRunning && await dlgScanSource(info, v)) { showSrc(); saveScanSettings(v); } });
  const body = h('div', { class: 'vbox' },
    fGroup('Scanner|Scanner', h('div', { class: 'hbox' }, src, srcBtn)),
    h('div', { class: 'hbox top' },
      fGroup('Vorlage|Paper source', fRadio(v, 'source', [['glass', '&Flachbett|Fl&atbed'], ['feeder', '&Einzug (ADF)|Document &feeder'], ['duplex', '&Beidseitig (Duplex)|&Duplex']])),
      fGroup('Bild|Image', fSelect(v, 'mode', '&Farben:|&Colors:', [['color', 'Farbe|Color'], ['gray', 'Graustufen|Greyscale'], ['bw', 'Schwarzweiß|Black and white']]),
        fSelect(v, 'dpi', '&Auflösung:|&Resolution:', SCAN_DPI.map(d => [d, d + ' dpi'])),
        fSelect(v, 'size', '&Größe:|Si&ze:', [['max', 'Ganze Glasfläche|Whole glass'], ['a4', 'A4'], ['a5', 'A5'], ['letter', 'Letter'], ['legal', 'Legal']]))),
    status);
  const setBusy = on => { scanRunning = on; document.body.classList.toggle('busy', on); if (ov) ov.querySelectorAll('.dlg-body button, .dlg-body input, .dlg-body select, .dlg-buttons .default').forEach(el => { el.disabled = on; }); };
  const run = async () => {
    if (scanRunning) return;
    saveScanSettings(v); setBusy(true);
    status.textContent = T('Scanne … (Abbrechen beendet den Scan)|Scanning … (Cancel stops the scan)');
    try {
      const r = await scanFetch('scan', { backend: v.backend, device: v.device, driver: v.driver, source: v.source, mode: v.mode, dpi: v.dpi, size: v.size });
      if (closed) return;
      const docs = [];
      for (const [i, id] of r.pages.entries()) {
        status.textContent = T(`Übertrage Seite ${i + 1} von ${r.pages.length} …|Transferring page ${i + 1} of ${r.pages.length} …`);
        docs.push(await scanDoc(await scanFetch('page', { id }, { blob: true }), v.mode, v.dpi));
      }
      setBusy(false); ov.closeDialog('done');
      for (const d of docs) app.addDoc(d);
      app.hint(docs.length === 1 ? T('1 Seite gescannt.|1 page scanned.') : T(`${docs.length} Seiten gescannt.|${docs.length} pages scanned.`));
    } catch (e) {
      setBusy(false);
      if (closed) return;
      status.textContent = scanErrText(e);
      if (e.code !== 'cancelled') msgbox(scanErrText(e) + (e.detail ? '\n\n' + e.detail : ''), { icon: 'error', title: T('Scannen|Acquire') });
    }
  };
  await dialog({ title: T('Scannen|Acquire'), body, init: o => { ov = o; },
    buttons: [{ id: 'scan', label: T('&Scannen|&Scan'), def: true, fn: run }, { id: 'cancel', label: T('Abbrechen|Cancel') }],
    onCancel: () => { closed = true; if (scanRunning) { scanFetch('cancel').catch(() => {}); setBusy(false); } },
    help: T('Legen Sie die Vorlage auf das Glas oder in den Einzug und klicken Sie auf „Scan“. Jede Seite öffnet sich in einem eigenen Fenster. „Whole glass“ scannt die ganze Glasfläche; überflüssige Ränder entfernen Sie danach mit Auswahl und Image > Crop to Selection. Für Fotos genügen meist 150–300 dpi.|Put the original on the glass or into the feeder and click “Scan”. Each page opens in its own window. “Whole glass” scans the entire glass; remove unwanted borders afterwards with a selection and Image > Crop to Selection. For photos, 150–300 dpi is usually enough.') });
}
