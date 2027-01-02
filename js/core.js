// Shared state, constants, and small helpers. No imports, so every module can use it.
export const $ = s => document.querySelector(s);
export const B = window.BIBLE.books;
export const NT_START = B.findIndex(b => b.code === 'MAT');
export const PAGE_W = 1080;
export const thumb = { held: false, used: false };   // the on-screen thumb eraser (ui.js): held = the pen erases
// Side button while the pen hovers (kept by ink.js): hover = held now, at = when it was last seen held, down = the pen is
// touching, erasing = this touch erases. On a Galaxy tablet with the button's Air command turned off, Chrome reports the
// held button as buttons 1 while hovering, and on the glass that same 1 just means "touching".
export const penState = { hover: false, at: -1e9, down: false, erasing: false, pressed: -1, clicked: -1e9 };
export const hoverButton = e => e.pointerType === 'pen' && !penState.down && !e.pressure && !!e.buttons;
// Erase instead of draw: thumb eraser held, or a pen side button / eraser end (some devices only report the
// button while hovering, so a hover with it held counts for the next touch).
// Android browsers keep a touch to themselves if the button is already down (they select text with it), so there the
// button works in the air: a double-click (or one click: Settings, ib.penClick = 'single') switches to the eraser, the next one back (ui.js).
// airClick gets every pen event while it isn't touching, and says true when the click or double-click is complete.
// Tablet browsers often ask for desktop sites and then call themselves "X11; Linux": with a touch screen, that's Android too.
export const isAndroid = (ua, touch) => /Android/.test(ua) || (/X11; Linux/.test(ua) && touch > 0);
export const ANDROID = isAndroid(navigator.userAgent, navigator.maxTouchPoints), CLICK_MS = 800, GAP_MS = 800;   // longest press, longest pause between the two
export function airClick(e, single = localStorage.getItem('ib.penClick') === 'single') {
  if (e.buttons && e.type !== 'pointerup') { if (penState.pressed < 0) penState.pressed = e.timeStamp; return false; }
  const from = penState.pressed, click = from >= 0 && e.timeStamp - from < CLICK_MS; penState.pressed = -1;
  if (!click || single) return click;
  const twice = from - penState.clicked < GAP_MS;
  penState.clicked = twice ? -1e9 : e.timeStamp;
  return twice;
}
export const penButton = e => (thumb.held && e.pointerType !== 'touch' && (thumb.used = true)) ||
  (e.pointerType === 'pen' && (!!(e.buttons & 34) || e.button === 2 || e.button === 5 || (e.type === 'pointerdown' && (penState.hover || e.timeStamp - penState.at < 120))));
export const MAX_W = 1150;               // at 100 % zoom, don't scale the page past this width
export const GAP = 36;                   // space between chapter pages when scrolling through chapters (page units)
export const LAYOUT = 2;                 // 1 = margin on the right (old), 2 = margin on the left
export const SVGNS = 'http://www.w3.org/2000/svg';
// Pen and highlighter colors line up by position: black (white in dark mode) goes with yellow, then red, blue,
// green, pink. Your own palette (Settings) is kept in _marks.palette and synced; setPalette() changes these
// arrays in place, so every module that imported them sees the new colors.
export const DEFAULT_PEN = ['#1f2a44', '#c0392b', '#1e6fd9', '#2e8b57', '#d6336c'];
export const DEFAULT_HL = ['#ffe15a', '#ff9e9e', '#9bd9ff', '#a6eb98', '#ffb0cf'];
export const PEN_COLORS = [...DEFAULT_PEN];
export const HL_COLORS = [...DEFAULT_HL];
export function setPalette(p) {
  PEN_COLORS.splice(0, PEN_COLORS.length, ...((p && p.pen && p.pen.length) ? p.pen : DEFAULT_PEN));
  HL_COLORS.splice(0, HL_COLORS.length, ...((p && p.hl && p.hl.length) ? p.hl : DEFAULT_HL));
}
export const WIDTHS = [1.6, 2.6, 4];
export const HL_WIDTHS = [14, 22, 32];

// Columns. Everything is stored in "left-margin" coordinates: margin column x 0–340, text column 340–1000.
// With the margin on the right, each column is drawn shifted (margin +680, text −320), which only works
// cleanly for ink that stays inside one column. That's what "Keep ink inside its column" enforces.
export const SPLIT = 340;
// Saved positions use one fixed layout (margin from 0, text column from 340), whatever is on screen, so
// notes stay put across settings and devices. The margin was widened from 320 to 400 (Dec 2026): the page
// grew by 80, the text column moved right by 80 on screen, and the margin's saved range grew to 0-400.
// SPLIT stays 340 for old items saved without a zone (they were all drawn in the 320-wide margin).
export const ZONE = { m: [3, 397], t: [343, 997], x: [3, 1077] };   // x = below the chapter's text: the whole page width
const LEFT_DX = { m: 0, t: 80, x: 0 }, RIGHT_DX = { m: 680, t: -320, x: 0 };

// ---- state (one place, so modules share it)
export const st = {
  b: 42, c: 0,                           // current book index, chapter index (0-based); default John 1
  tool: 'pen', color: { pen: PEN_COLORS[0], hl: HL_COLORS[0] }, width: WIDTHS[1], hlWidth: HL_WIDTHS[1], tsize: 14,
  k: 1, zoom: 1, lock: false, side: 'left', contain: true, hlStraight: true, noMargin: false,
  readOnly: false,                       // "Just read" a translation with no notebook (notebooks.js)
  mode: 'scroll',                        // always 'scroll' (continuous) since v126; 'page' = one chapter at a time, no longer offered
  activeText: null,
  dark: false, red: localStorage.getItem('ib.red') !== '0',   // theme.js
  nb: localStorage.getItem('ib.nb') || 'main', nbTr: 'bsb',   // current notebook and its translation (notebooks.js)
};
// Is the notes margin hidden? Notebooks use your saved choice (st.noMargin); "Just read" has no notes, so it
// starts hidden, and the margin button shows it for that reading only (st.readMargin, never saved).
export const marginHidden = () => st.readOnly ? !st.readMargin : st.noMargin;
const PREF_KEYS = ['color', 'width', 'hlWidth', 'tsize', 'zoom', 'lock', 'side', 'contain', 'hlStraight', 'noMargin'];
try { const p = JSON.parse(localStorage.getItem('ib.pos') || '{}'); st.b = p.b ?? st.b; st.c = p.c ?? st.c; } catch (e) {}
try { Object.assign(st, JSON.parse(localStorage.getItem('ib.prefs') || '{}'), { mode: 'scroll' }); } catch (e) {}
if (!(st.b >= 0 && st.b < B.length)) st.b = 42;
if (!(st.c >= 0 && st.c < B[st.b].ch.length)) st.c = 0;
export const prefs = () => localStorage.setItem('ib.prefs', JSON.stringify(Object.fromEntries(PREF_KEYS.map(k => [k, st[k]]))));

// ---- Device mode (ui.js applies it; Settings #device, ib.device = auto | tablet | phone | computer).
// Automatic: a mouse/touchpad as the main pointer (fine + hover) = computer; a touch screen whose short side is
// under 600 CSS px = phone (stays a phone when turned sideways); anything else (tablets, pen) = tablet.
export function pickDevice({ short, fine, hover }) {
  if (fine && hover) return 'computer';
  return short < 600 ? 'phone' : 'tablet';
}
export const device = () => document.body.dataset.device || 'tablet';
export const DEVICE_NAMES = { tablet: 'Tablet', phone: 'Phone', computer: 'Computer' };
// v112 replaced the Read/Study/Write layouts, saved layouts, the finger/pen switch and the top-bar mode with
// device modes. Once per device, those settings go back to their defaults (the user's choice); the button
// picker only stays if it was in use. Runs here, before any module reads them.
if (typeof document !== 'undefined' && document.getElementById('bar') && !localStorage.getItem('ib.devMig')) {
  if (localStorage.getItem('ib.bar') !== 'custom') localStorage.removeItem('ib.barHide');
  for (const k of ['layouts', 'barRow', 'autoHide', 'stCompact', 'stW', 'stH', 'palette', 'fitText', 'density', 'ftMin', 'finger', 'bar']) localStorage.removeItem('ib.' + k);
  localStorage.setItem('ib.devMig', '1');
}

// ---- simpler start: only on a device (or browser) that has never opened Scribble
// Fewer writing tools in the bar (the rest in ⋯ More, where "Show all tools" puts them back: custom.js), Study closed
// on a computer, and a phone opens ready to read: View on, notes margin hidden. These are ordinary settings, written
// once; nothing here runs again, and a device that has been used before is never touched.
export const SIMPLE = ['tabs', 'lasso', 'note', 'widths'];
// Is anything still tucked away from that start? (⋯ More then offers "Show all tools", custom.js showAllTools.)
export const simpleOn = () => { try { return localStorage.getItem('ib.simple') === '1' && JSON.parse(localStorage.getItem('ib.barHide')).some(k => SIMPLE.includes(k)); } catch (e) { return false; } };
// What to write for a new device, or null for one that has been used. get(key) reads localStorage.
export function simpleStart(get, device) {
  if (['tour', 'pos', 'prefs', 'nb', 'device', 'barHide', 'barAdd'].some(k => get('ib.' + k) != null)) return null;
  const phone = device === 'phone', w = { 'ib.simple': '1', 'ib.barHide': JSON.stringify(SIMPLE.filter(k => !phone || k !== 'tabs')) };
  if (phone) w['ib.viewOnly'] = '1';
  if (device === 'computer') w['ib.stShut'] = '1';
  return w;
}
// ---- starting layouts (presets.js has the cards in Settings). hide = buttons moved to ⋯ More. The simple ones and the
// phone's are the same as simpleStart above (test.html checks that).
export const PRESETS = [
  { id: 'phone', device: 'phone', name: 'Phone', about: 'Just the text, ready to read. Tap View to highlight; the rest is in ⋯ More.', hide: SIMPLE.filter(k => k !== 'tabs'), docked: false, study: false, noMargin: true },
  { id: 'tablet-simple', device: 'tablet', name: 'Simple', about: 'The page and its margin, with a few pen tools in a short top bar.', hide: SIMPLE, docked: false, study: false, noMargin: false },
  { id: 'tablet-study', device: 'tablet', name: 'Study', about: 'Every pen tool docked beside the page, and Study open.', hide: [], docked: true, study: true, noMargin: false },
  { id: 'computer-simple', device: 'computer', name: 'Simple', about: 'The page and its margin, with a short top bar. Study stays closed.', hide: SIMPLE, docked: false, study: false, noMargin: false },
  { id: 'computer-study', device: 'computer', name: 'Study', about: 'Every tool in the top bar, and Study open beside the page.', hide: [], docked: false, study: true, noMargin: false },
];
const listAt = (get, k) => { try { return JSON.parse(get(k)) || []; } catch (e) { return []; } };
// The settings a layout writes (null = removed). get(key) reads localStorage. Your label choice and docked side stay.
export function presetKeys(p, get) {
  const hide = [...p.hide, ...listAt(get, 'ib.barHide').filter(k => k === 'labels')], was = get('ib.palette');
  return { 'ib.barHide': hide.length ? JSON.stringify(hide) : null, 'ib.barAdd': null, 'ib.simple': p.hide.length ? '1' : null,
    'ib.palette': p.docked ? (was && was !== 'bar' ? was : 'auto') : null, 'ib.stShut': p.study ? null : '1', 'ib.stStart': p.study && p.device === 'tablet' ? '1' : null,
    ...(p.device === 'phone' ? { 'ib.viewOnly': '1' } : {}) };
}
// Is the screen set up like this layout? (Study isn't counted: it opens and closes all the time.)
export function presetOn(p, get, noMargin) {
  const hide = listAt(get, 'ib.barHide').filter(k => k !== 'labels').sort().join(), pal = get('ib.palette');
  return hide === [...p.hide].sort().join() && !listAt(get, 'ib.barAdd').length && !!noMargin === p.noMargin
    && (p.device === 'phone' ? get('ib.viewOnly') === '1' : (!!pal && pal !== 'bar') === p.docked);
}
export const newDevice = (() => {
  if (typeof document === 'undefined' || !document.getElementById('bar') || new URLSearchParams(location.search).has('selftest')) return false;
  try { if (window.frameElement) return false; } catch (e) { return false; }
  const d = pickDevice({ short: Math.min(screen.width, screen.height), fine: matchMedia('(pointer: fine)').matches, hover: matchMedia('(hover: hover)').matches });
  const w = simpleStart(k => localStorage.getItem(k), d); if (!w) return false;
  for (const k in w) localStorage.setItem(k, w[k]);
  if (d === 'phone') { st.noMargin = true; prefs(); }
  return true;
})();

// Stroke / text box / note -> its DOM element (kept out of storage).
export const els = new WeakMap();

// ---- simple event hooks, so modules don't need to import each other in circles
const handlers = {};
export const on = (name, fn) => (handlers[name] ||= []).push(fn);
export const emit = (name, ...args) => (handlers[name] || []).forEach(fn => fn(...args));

// ---- numbers & strings
export const r1 = n => Math.round(n * 10) / 10;
export const r2 = n => Math.round(n * 100) / 100;
export const f1 = n => (Math.round(n * 10) / 10).toString();
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const chapKey = (b, c) => `${B[b].code}.${c + 1}`;
// Storage key for a chapter's ink in a notebook: "JHN.3" for the first notebook, "<id>/JHN.3" for others.
export const inkKey = (nb, b, c) => (nb === 'main' ? '' : nb + '/') + chapKey(b, c);
export const refName = (b, c) => `${B[b].name} ${c + 1}`;
// Short book names: Books screen tiles and the phone's top bar.
export const ABBR = { GEN: 'Gen', EXO: 'Exod', LEV: 'Lev', NUM: 'Num', DEU: 'Deut', JOS: 'Josh', JDG: 'Judg', RUT: 'Ruth', '1SA': '1 Sam', '2SA': '2 Sam',
  '1KI': '1 Kgs', '2KI': '2 Kgs', '1CH': '1 Chr', '2CH': '2 Chr', EZR: 'Ezra', NEH: 'Neh', EST: 'Esth', JOB: 'Job', PSA: 'Ps', PRO: 'Prov',
  ECC: 'Eccl', SNG: 'Song', ISA: 'Isa', JER: 'Jer', LAM: 'Lam', EZK: 'Ezek', DAN: 'Dan', HOS: 'Hos', JOL: 'Joel', AMO: 'Amos', OBA: 'Obad',
  JON: 'Jonah', MIC: 'Mic', NAM: 'Nah', HAB: 'Hab', ZEP: 'Zeph', HAG: 'Hag', ZEC: 'Zech', MAL: 'Mal', MAT: 'Matt', MRK: 'Mark', LUK: 'Luke',
  JHN: 'John', ACT: 'Acts', ROM: 'Rom', '1CO': '1 Cor', '2CO': '2 Cor', GAL: 'Gal', EPH: 'Eph', PHP: 'Phil', COL: 'Col', '1TH': '1 Thess',
  '2TH': '2 Thess', '1TI': '1 Tim', '2TI': '2 Tim', TIT: 'Titus', PHM: 'Phlm', HEB: 'Heb', JAS: 'Jas', '1PE': '1 Pet', '2PE': '2 Pet',
  '1JN': '1 John', '2JN': '2 John', '3JN': '3 John', JUD: 'Jude', REV: 'Rev' };
export const refShort = (b, c) => `${ABBR[B[b].code] || B[b].name} ${c + 1}`;
export function neighbor(b, c, d) {
  c += d;
  if (c < 0) { if (b === 0) return null; b--; c = B[b].ch.length - 1; }
  if (c >= B[b].ch.length) { if (b === B.length - 1) return null; b++; c = 0; }
  return { b, c };
}

// ---- columns
export const offX = z => (st.side === 'right' ? RIGHT_DX : LEFT_DX)[z];
export const zoneAtScreen = x => st.side === 'right' ? (x >= 660 ? 'm' : 't') : (x < 420 ? 'm' : 't');
// The column at a page point: below the chapter's text there are no columns ('x', full width, never shifts).
export const zoneAt = (page, x, y) => page && page.textEnd && y > page.textEnd ? 'x' : zoneAtScreen(x);
export const zoneOf = o => o.z || ((o.bb ? (o.bb[0] + o.bb[2]) / 2 : o.x + o.w / 2) < SPLIT ? 'm' : 't');
export const clampX = (x, z) => st.contain ? Math.min(ZONE[z][1], Math.max(ZONE[z][0], x)) : x;

// ---- small UI helpers
export function show(id, on = true) { $('#' + id).hidden = !on; }
// Reading / My Stuff shown full screen (not as a sidebar): opening a chapter from them closes them.
export const isFull = id => $('#' + id).classList.contains('full');
export const closesOnGo = id => isFull(id) || innerWidth < 900;
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600);
}

// In-app yes/no or text dialog (native confirm/prompt are blocked in some app windows).
// ask('Delete?') -> true/false;  ask('Name:', { input: 'default' }) -> string or null.  list: suggestions for the input.
export function ask(msg, opts = {}) {
  return new Promise(res => {
    const d = $('#dialog'), inp = $('#dlgInput');
    $('#dlgMsg').textContent = msg;
    $('#dlgOk').textContent = opts.ok || 'OK';
    $('#dlgCancel').hidden = !!opts.alert;
    inp.hidden = opts.input == null; inp.value = opts.input ?? '';
    $('#dlgList').innerHTML = (opts.list || []).map(x => `<option value="${esc(x)}">`).join('');
    d.hidden = false;
    setTimeout(() => (opts.input != null ? inp : $('#dlgOk')).focus(), 0);
    const done = v => { d.hidden = true; $('#dlgOk').onclick = $('#dlgCancel').onclick = inp.onkeydown = null; res(v); };
    $('#dlgOk').onclick = () => done(opts.input != null ? inp.value : true);
    $('#dlgCancel').onclick = () => done(opts.input != null ? null : false);
    inp.onkeydown = e => { if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); };
  });
}

// ---- Dark mode: ink and text-box colors are stored as picked (light-page colors) and shown with their
// lightness flipped on dark pages (navy pen -> light blue, yellow highlighter -> deep gold), same hue.
const darkCache = new Map();
// hl: highlighter colors go deeper still, so light text on top stays readable.
// Even highlighters (Settings, ib.hlEven, on by default): every highlight color is drawn at the same perceived
// lightness (CIE L*), keeping its hue and saturation, so blue or red shows as strongly as yellow, on light and
// dark pages. Only the drawing changes; stored colors stay as picked.
export const HL_LSTAR = { light: 85, dark: 42 };   // dark 42 = the old dark yellow, so yellow keeps its look
export const hlEven = () => localStorage.getItem('ib.hlEven') !== '0';
export const clearInkColors = () => darkCache.clear();
const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const lstar = hex => { const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255)); const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
function hsl2hex(hu, s, L) {
  const C = (1 - Math.abs(2 * L - 1)) * s, X = C * (1 - Math.abs((hu % 2 + 2) % 2 - 1)), m = L - C / 2;
  const [r1, g1, b1] = hu < 1 ? [C, X, 0] : hu < 2 ? [X, C, 0] : hu < 3 ? [0, C, X] : hu < 4 ? [0, X, C] : hu < 5 ? [X, 0, C] : [C, 0, X];
  return '#' + [r1, g1, b1].map(v => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0')).join('');
}
export function inkColor(c, hl) {
  if (!c || c[0] !== '#' || (!st.dark && !(hl && hlEven()))) return c;
  const key = c + (hl ? 'h' : '') + (st.dark ? 'd' : 'l') + (hl && hlEven() ? 'e' : '');
  if (darkCache.has(key)) return darkCache.get(key);
  let h = c.slice(1); if (h.length === 3) h = [...h].map(x => x + x).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  let hu = 0;
  if (d) hu = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  if (hu < 0) hu += 6;                       // pinks/magentas (red with more blue than green) came out orange
  if (hl && hlEven()) {                      // find the lightness that gives the target L*, same hue and saturation
    const target = HL_LSTAR[st.dark ? 'dark' : 'light'];
    let lo = 0, hi = 1, out = c;
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; out = hsl2hex(hu, s, mid); if (lstar(out) < target) lo = mid; else hi = mid; }
    darkCache.set(key, out);
    return out;
  }
  // Near-black pens (the standard one is navy #1f2a44) turn near-white, not pale blue: their tint fades out below 35% lightness.
  const s2 = hl ? s : s * Math.min(1, Math.max(0, (l - 0.2) / 0.15));
  const L = (0.12 + 0.8 * (1 - l)) * (hl ? 0.62 : 1), C = (1 - Math.abs(2 * L - 1)) * s2, X = C * (1 - Math.abs((hu % 2 + 2) % 2 - 1)), m = L - C / 2;
  const [r1, g1, b1] = hu < 1 ? [C, X, 0] : hu < 2 ? [X, C, 0] : hu < 3 ? [0, C, X] : hu < 4 ? [0, X, C] : hu < 5 ? [X, 0, C] : [C, 0, X];
  const out = '#' + [r1, g1, b1].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
  darkCache.set(key, out);
  return out;
}
