'use strict';
// ---------------------------------------------------------------- Eigene 16x16-Symbole (SVG)
const ICONS = {
  new: '<path d="M3.5 1.5h6l3 3v10h-9z" fill="#fff" stroke="#000"/><path d="M9.5 1.5v3h3" fill="none" stroke="#000"/>',
  open: '<path d="M1.5 13.5v-10h4l1 1h5v2" fill="#ffff80" stroke="#000"/><path d="M1.5 13.5l2.5-6h11l-2.5 6z" fill="#c0c000" stroke="#000"/>',
  browse: '<rect x="1.5" y="2.5" width="13" height="11" fill="#fff" stroke="#000"/><rect x="3" y="4" width="4" height="3" fill="#0080ff"/><rect x="9" y="4" width="4" height="3" fill="#00a000"/><rect x="3" y="9" width="4" height="3" fill="#ff4000"/><rect x="9" y="9" width="4" height="3" fill="#c000c0"/>',
  save: '<path d="M1.5 1.5h12l1 1v12h-13z" fill="#808080" stroke="#000"/><rect x="4" y="2" width="8" height="5" fill="#fff"/><rect x="4" y="10" width="8" height="4" fill="#c0c0c0"/><rect x="9" y="11" width="2" height="3" fill="#000"/>',
  print: '<rect x="4.5" y="1.5" width="7" height="5" fill="#fff" stroke="#000"/><rect x="1.5" y="6.5" width="13" height="6" fill="#c0c0c0" stroke="#000"/><rect x="4.5" y="10.5" width="7" height="4" fill="#fff" stroke="#000"/><rect x="12" y="8" width="1.5" height="1.5" fill="#0c0"/>',
  undo: '<path d="M4.5 6.5h5a3.5 3.5 0 0 1 0 7h-4" fill="none" stroke="#000080" stroke-width="2"/><path d="M1 6.5l4.5-4.5v9z" fill="#000080"/>',
  redo: '<path d="M11.5 6.5h-5a3.5 3.5 0 0 0 0 7h4" fill="none" stroke="#000080" stroke-width="2"/><path d="M15 6.5l-4.5-4.5v9z" fill="#000080"/>',
  cut: '<circle cx="4.5" cy="12" r="2.2" fill="none" stroke="#000" stroke-width="1.2"/><circle cx="11.5" cy="12" r="2.2" fill="none" stroke="#000" stroke-width="1.2"/><path d="M6 10.2L11 1.5M10 10.2L5 1.5" stroke="#000" fill="none"/>',
  copy: '<path d="M1.5 1.5h6l2 2v7h-8z" fill="#fff" stroke="#000"/><path d="M6.5 5.5h6l2 2v7h-8z" fill="#fff" stroke="#000"/>',
  paste: '<rect x="1.5" y="2.5" width="10" height="12" fill="#c08040" stroke="#000"/><rect x="4" y="1" width="5" height="3" fill="#c0c0c0" stroke="#000" stroke-width=".8"/><path d="M7.5 6.5h5l2 2v6h-7z" fill="#fff" stroke="#000"/>',
  fullscreen: '<rect x="1.5" y="2.5" width="13" height="9" fill="#008080" stroke="#000"/><path d="M4 9l3-3 2 2 3-3" stroke="#ff0" fill="none"/><rect x="5" y="12" width="6" height="1.5" fill="#808080"/><rect x="3" y="13.5" width="10" height="1.5" fill="#000"/>',
  normal: '<circle cx="8" cy="8" r="6.5" fill="#fff" stroke="#000"/><text x="8" y="10.8" font-size="7" font-family="Arial,sans-serif" font-weight="bold" text-anchor="middle">1:1</text>',
  zoomin: '<circle cx="6.5" cy="6.5" r="4.5" fill="#fff" stroke="#000"/><path d="M10 10l4.5 4.5" stroke="#000" stroke-width="2.2"/><path d="M4 6.5h5M6.5 4v5" stroke="#000"/>',
  zoomout: '<circle cx="6.5" cy="6.5" r="4.5" fill="#fff" stroke="#000"/><path d="M10 10l4.5 4.5" stroke="#000" stroke-width="2.2"/><path d="M4 6.5h5" stroke="#000"/>',
  tooltgl: '<path d="M14.5 .8l.7.7-5.7 7.3-2.3-2.3z" fill="#e0c000" stroke="#000" stroke-width=".7"/><path d="M7 6.7l2.3 2.3-1.1 1.1-2.3-2.3z" fill="#c0c0c0" stroke="#000" stroke-width=".5"/><path d="M5.6 9.1c-2.1 0-2.6 1.6-3.1 3.1S1 14 1 14c3 .6 5.2-1 5.7-3.2z" fill="#000" stroke="#000" stroke-width=".6"/>',
  ctrltgl: '<rect x=".5" y="3.5" width="15" height="9" fill="#c0c0c0" stroke="#000"/><rect x="1" y="4" width="14" height="2" fill="#000080"/><rect x="2.5" y="7.5" width="7" height="3" fill="#fff" stroke="#808080"/><rect x="10.5" y="7.5" width="3" height="3" fill="#c0c0c0" stroke="#000"/>',
  colortgl: '<rect x="1" y="1" width="2" height="14" fill="#f00"/><rect x="3" y="1" width="2" height="14" fill="#f80"/><rect x="5" y="1" width="2" height="14" fill="#ff0"/><rect x="7" y="1" width="2" height="14" fill="#0c0"/><rect x="9" y="1" width="2" height="14" fill="#0cf"/><rect x="11" y="1" width="2" height="14" fill="#00f"/><rect x="13" y="1" width="2" height="14" fill="#c0c"/>',
  histtgl: '<rect x=".5" y="1.5" width="15" height="13" fill="#000" stroke="#000"/><path d="M1 14L3 11 5 12 7 6 9 9 11 4 13 10 15 8V14z" fill="#fff"/>',
  install: '<rect x="1.5" y="1.5" width="13" height="10" fill="#f0e8c8" stroke="#000"/><rect x="3.5" y="3.5" width="9" height="6" fill="#fff" stroke="#000"/><path d="M5.5 14.5h5" stroke="#000" stroke-width="2"/><path d="M8 3.5v4" stroke="#008000" stroke-width="2"/><path d="M5 6.5h6L8 9.5z" fill="#008000"/>',
  help: '<path d="M1.5 1.5v10l2.5-2.5 2 4 1.5-.7-2-4h3.5z" fill="#fff" stroke="#000" stroke-width=".8"/><text x="12" y="11" font-size="10" font-weight="bold" fill="#000080" text-anchor="middle" font-family="Arial,sans-serif">?</text>',
  // Werkzeuge
  zoom: '<circle cx="6.5" cy="6.5" r="4.5" fill="#c0e0ff" stroke="#000"/><path d="M4.5 5a2.5 2.5 0 0 1 2-1.5" stroke="#fff" fill="none"/><path d="M10 10l4.5 4.5" stroke="#804000" stroke-width="2.5"/>',
  mover: '<path d="M5.5 15.5l-3-5c-.6-1 .6-1.8 1.3-1L5.5 11V3a1 1 0 0 1 2 0v5V2a1 1 0 0 1 2 0v6V3a1 1 0 0 1 2 0v5.5V5a1 1 0 0 1 2 0v6.5c0 2-1 4-2 4z" fill="#fff" stroke="#000" stroke-width=".9"/>',
  crop: '<path d="M4 .5v11h11" fill="none" stroke="#000" stroke-width="2"/><path d="M.5 4h11v11" fill="none" stroke="#808080" stroke-width="2"/><path d="M5 10l7-7" stroke="#c00" stroke-dasharray="1 1"/>',
  selection: '<rect x="2.5" y="3.5" width="11" height="9" fill="none" stroke="#000" stroke-dasharray="2 1"/>',
  freehand: '<path d="M4 12C1 9 2 3 8 3s7 4 5 6.5-6 2.5-8 1.5c-.5 2 .5 3.5 2.5 4" fill="none" stroke="#000" stroke-dasharray="2 1"/>',
  wand: '<path d="M2 14.5l8-8" stroke="#000" stroke-width="2.4"/><path d="M2.3 14.2l2.5-2.5" stroke="#fff" stroke-width="1"/><path d="M12 .5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" fill="#ff0" stroke="#000" stroke-width=".6"/>',
  dropper: '<path d="M1.5 14.5l1-3 6-6 2 2-6 6z" fill="#fff" stroke="#000"/><path d="M9 3l2-2 4 4-2 2z" fill="#000"/><path d="M7.5 3.5l5 5" stroke="#000" stroke-width="1.4"/><path d="M2.5 13.5l1.5-1.5" stroke="#00f" stroke-width="1.5"/>',
  paintbrush: '<path d="M14.5 .8l.7.7-5.7 7.3-2.3-2.3z" fill="#c08040" stroke="#000" stroke-width=".7"/><path d="M7 6.7l2.3 2.3-1.1 1.1-2.3-2.3z" fill="#c0c0c0" stroke="#000" stroke-width=".5"/><path d="M5.6 9.1c-2.1 0-2.6 1.6-3.1 3.1S1 14 1 14c3 .6 5.2-1 5.7-3.2z" fill="#f00" stroke="#000" stroke-width=".6"/>',
  clone: '<rect x="2.5" y="11.5" width="11" height="3" fill="#808080" stroke="#000"/><path d="M6.5 11.5v-4h3v4" fill="#c08040" stroke="#000"/><circle cx="8" cy="4.5" r="3" fill="#c08040" stroke="#000"/><rect x="3" y="14.5" width="10" height="1" fill="#00f"/>',
  replacer: '<path d="M14.5 .8l.7.7-4 5-1.6-1.6z" fill="#c08040" stroke="#000" stroke-width=".6"/><path d="M8.6 5.9c-1.5 0-1.8 1.2-2.2 2.2-.3 1-1 1.3-1 1.3 2 .4 3.6-.7 4-2.2z" fill="#00f"/><rect x=".5" y="10.5" width="5" height="5" fill="#f00" stroke="#000" stroke-width=".7"/><rect x="10.5" y="10.5" width="5" height="5" fill="#00f" stroke="#000" stroke-width=".7"/><path d="M6.5 13h3M8 11.5l1.5 1.5L8 14.5" fill="none" stroke="#000"/>',
  retouch: '<path d="M6 15.5v-4l-2.3-2.3v-2l2.3 1V1.8a1 1 0 0 1 2 0V7h.8V5.8a1 1 0 0 1 2 0V7h.8V6.3a1 1 0 0 1 2 0V11l-1.2 4.5z" fill="#ffd8b0" stroke="#000" stroke-width=".8"/>',
  eraser: '<path d="M1.5 11.5l6-6 5 5-4 4h-4z" fill="#fff" stroke="#000"/><path d="M7.5 5.5l3-3 5 5-3 3z" fill="#f080a0" stroke="#000"/>',
  airbrush: '<rect x="8.5" y="5.5" width="6" height="9.5" rx="1" fill="#c0c0c0" stroke="#000"/><rect x="10" y="2.5" width="3" height="3" fill="#000"/><path d="M7.5 3.5h2.5" stroke="#000"/><g fill="#f00"><rect x="1" y="1" width="1.3" height="1.3"/><rect x="4" y="2.5" width="1.3" height="1.3"/><rect x="2" y="5" width="1.3" height="1.3"/><rect x="5.5" y="0.5" width="1.3" height="1.3"/><rect x="5" y="5" width="1.3" height="1.3"/><rect x=".5" y="7.5" width="1.3" height="1.3"/><rect x="3.5" y="8" width="1.3" height="1.3"/></g>',
  fill: '<path d="M2.5 7.5l5-5 6 6-5 5z" fill="#c0c0c0" stroke="#000"/><path d="M2.5 7.5h11" stroke="#000"/><path d="M13.5 8.5c1 2 1.6 3.5 1.6 4.5a1.6 1.6 0 0 1-3.2 0c0-1 .6-2.5 1.6-4.5z" fill="#00f"/>',
  text: '<text x="8" y="14" font-size="15" font-family="Times New Roman,Liberation Serif,serif" font-weight="bold" text-anchor="middle">A</text>',
  line: '<path d="M2 14L14 2" stroke="#0000c0" stroke-width="1.8"/>',
  shapes: '<rect x="2.5" y="2.5" width="11" height="11" fill="none" stroke="#000080" stroke-width="2"/>',
  swap: '<path d="M2 5h8l-2-2M14 11H6l2 2" fill="none" stroke="#000" stroke-width="1.2"/>',
};
function iconSVG(name, size = 16) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16">${ICONS[name] || ''}</svg>`;
}
const _curCache = {};
function toolCursor(id) {
  if (_curCache[id]) return _curCache[id];
  let svg, hx = 8, hy = 8;
  const cross = '<path d="M8 0v6M8 10v6M0 8h6M10 8h6" stroke="#fff" stroke-width="3"/><path d="M8 0v6M8 10v6M0 8h6M10 8h6" stroke="#000"/>';
  if (id === 'zoom') { svg = `<g>${ICONS.zoom}</g>`; hx = 6; hy = 6; }
  else if (id === 'dropper') { svg = `<g transform="translate(0 0)">${ICONS.dropper}</g>`; hx = 2; hy = 14; }
  else if (id === 'fill') { svg = `${cross}<g transform="translate(13 12)">${ICONS.fill}</g>`; }
  else svg = `${cross}<g transform="translate(13 12)">${ICONS[id] || ''}</g>`;
  const full = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${svg}</svg>`;
  return _curCache[id] = `url("data:image/svg+xml,${encodeURIComponent(full)}") ${hx} ${hy}, crosshair`;
}
