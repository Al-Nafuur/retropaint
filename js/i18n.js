'use strict';
// Sprachumschaltung: Texte werden als 'Deutsch|English' geschrieben.
const LANG = (() => {
  // Standard ist Englisch (wie das Original); Deutsch lässt sich unter File > Preferences wählen.
  try { const l = localStorage.getItem('rp.lang'); if (l === 'de' || l === 'en') return l; } catch (e) {}
  return 'en';
})();
function T(s) { const i = s.indexOf('|'); return i < 0 ? s : (LANG === 'de' ? s.slice(0, i) : s.slice(i + 1)); }
function keyLabel(k) {
  if (!k) return '';
  k = k.replace('Plus', '+').replace('Minus', '-');
  if (LANG !== 'de') return k;
  return k.replace('Ctrl', 'Strg').replace('Shift', 'Umschalt').replace('Del', 'Entf');
}
