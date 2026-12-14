// Screen layout options (Settings → Layout), all per device in localStorage:
//   ib.barRow     'one' (default): the top bar stays one row (panel captions hidden) when it fits | 'wrap'
//   ib.autoHide   '1': the top bar slides away while you scroll down the page, back on scroll up / top edge
//   ib.stCompact  '1' (default): Study header in two short rows (tabs scroll sideways, icon-only buttons)
//   ib.stW, ib.stH  Study panel width (px, beside the page) / height (share of the screen, at the bottom),
//                 set by dragging its edge (#stGrip); removed = default size
//   ib.palette    'bar' (default) | 'auto' | 'left' | 'right': pen tools in the top bar or a floating strip
//                 (#floatTools); 'auto' = the side away from your writing hand (ib.hand), so your hand doesn't cover it
//   ib.fitText    '1': with the margin hidden, the text column fills the width (no size cap; viewer.layout)
//   ib.density    'comfortable' (default) | 'compact': tighter panel lists (html[data-density])
//   ib.layouts    your saved presets {name: {key: value}}; PRESETS are the built-in ones. The top bar's
//                 Layout button (#layoutBtn) switches between them.
// Phone mode (body.simple) keeps its own bar: no one-row, floating palette or auto-hide there.
import { $, esc, emit, toast, ask, marginHidden } from './core.js';

const KEYS = ['barRow', 'autoHide', 'stCompact', 'stW', 'stH', 'palette', 'fitText', 'density'];
const get = k => localStorage.getItem('ib.' + k);
const set = (k, v) => v == null || v === '' ? localStorage.removeItem('ib.' + k) : localStorage.setItem('ib.' + k, v);
const cl = document.body.classList, root = document.documentElement;
const simple = () => cl.contains('simple');

export const PRESETS = {
  Read: { barRow: 'one', autoHide: '1', stCompact: '1', palette: 'bar', fitText: '1', density: 'comfortable', margin: 'hidden' },
  Study: { barRow: 'one', autoHide: '0', stCompact: '1', stW: '520', palette: 'bar', fitText: '0', density: 'compact', margin: 'shown' },
  Write: { barRow: 'one', autoHide: '0', stCompact: '1', palette: 'auto', fitText: '0', density: 'comfortable', margin: 'shown' },
};
const saved = () => { try { return JSON.parse(get('layouts')) || {}; } catch (e) { return {}; } };

// ---- apply everything from localStorage
function apply() {
  cl.toggle('onerow', get('barRow') !== 'wrap');
  cl.toggle('stcompact', get('stCompact') !== '0');
  cl.toggle('autohide', get('autoHide') === '1');
  if (get('autoHide') !== '1') cl.remove('barhid');
  root.dataset.density = get('density') === 'compact' ? 'compact' : 'comfortable';
  const w = +get('stW'), h = +get('stH');
  w ? root.style.setProperty('--stW', Math.min(w, innerWidth - 280) + 'px') : root.style.removeProperty('--stW');
  h ? root.style.setProperty('--stH', h * 100 + 'vh') : root.style.removeProperty('--stH');
  placeTools();
  fitBar();
  syncControls();
  emit('resized');
}

// ---- one-row bar: falls back to wrapping when it doesn't fit
function fitBar() {
  if (!cl.contains('onerow') || simple()) { cl.remove('barwrap'); return; }
  cl.remove('barwrap');
  const bar = $('#bar');
  if (bar.scrollWidth > bar.clientWidth + 1) cl.add('barwrap');
}
addEventListener('resize', () => { apply(); });

// ---- floating pen palette: #tools moves into #floatTools (handlers stay, they're bound by id)
const ft = document.createElement('aside');
ft.id = 'floatTools'; ft.hidden = true;
ft.innerHTML = '<button id="ftMin" class="ftmin" title="Fold the pen tools away (tap again to open)">⋯</button>';
document.body.append(ft);
$('#ftMin').onclick = () => { ft.classList.toggle('min'); localStorage.setItem('ib.ftMin', ft.classList.contains('min') ? '1' : '0'); };
ft.classList.toggle('min', get('ftMin') === '1');
function placeTools() {
  const p = get('palette'), side = p === 'auto' ? (localStorage.getItem('ib.hand') === 'left' ? 'right' : 'left') : p;
  const tools = $('#tools'), float = (side === 'left' || side === 'right') && !simple();
  ft.hidden = !float;
  ft.classList.toggle('left', side === 'left'); ft.classList.toggle('right', side !== 'left');
  if (float && tools.parentNode !== ft) ft.append(tools);
  if (!float && tools.parentNode !== $('#bar')) $('#bar').insertBefore(tools, $('#zoom'));
}
// Re-place when phone mode (body.simple) switches. Only that: our own class changes (barwrap, barhid)
// must not trigger it, or measuring the bar would loop.
let wasSimple = simple();
new MutationObserver(() => { if (simple() !== wasSimple) { wasSimple = simple(); placeTools(); fitBar(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// ---- auto-hide bar
{
  const sc = $('#scroll');
  let last = sc.scrollTop, acc = 0;
  const busy = () => document.activeElement === $('#q') || cl.contains('searching') || !$('#menu').hidden;
  const showBar = () => { acc = 0; cl.remove('barhid'); };
  sc.addEventListener('scroll', () => {
    const y = sc.scrollTop, dy = y - last; last = y;
    if (!cl.contains('autohide') || simple()) return;
    if (y < 40) return showBar();
    acc = Math.sign(dy) === Math.sign(acc) ? acc + dy : dy;
    if (acc > 60 && !busy()) cl.add('barhid');
    else if (acc < -30) showBar();
  }, { passive: true });
  const peek = document.createElement('div');
  peek.id = 'barPeek'; peek.title = 'Show the top bar';
  peek.onpointerdown = peek.onpointerenter = showBar;
  document.body.append(peek);
}

// ---- drag the Study panel's edge to resize it (side: width; bottom: height)
{
  const grip = document.createElement('div');
  grip.id = 'stGrip'; grip.title = 'Drag to resize the panel (double-tap: default size)';
  $('#study').append(grip);
  let drag = null, raf = 0;
  grip.onpointerdown = e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    drag = { bottom: cl.contains('docked-bottom') };
  };
  grip.onpointermove = e => {
    if (!drag) return;
    if (drag.bottom) drag.v = Math.min(0.8, Math.max(0.2, 1 - e.clientY / innerHeight));
    else drag.v = Math.round(Math.min(innerWidth - 280, Math.max(280, innerWidth - e.clientX)));
    root.style.setProperty(drag.bottom ? '--stH' : '--stW', drag.bottom ? drag.v * 100 + 'vh' : drag.v + 'px');
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => emit('resized'));
  };
  grip.onpointerup = grip.onpointercancel = () => {
    if (drag && drag.v) set(drag.bottom ? 'stH' : 'stW', drag.bottom ? drag.v.toFixed(3) : drag.v);
    drag = null; emit('resized');
  };
  grip.ondblclick = () => { set('stW'); set('stH'); apply(); };
}

// ---- presets
function current() {
  const o = Object.fromEntries(KEYS.map(k => [k, get(k)]).filter(([, v]) => v != null));
  o.margin = marginHidden() ? 'hidden' : 'shown';
  return o;
}
export function applyPreset(p) {
  for (const k of KEYS) set(k, p[k]);
  if (p.margin && (p.margin === 'hidden') !== marginHidden()) $('#marginBtn').click();
  apply();
}
const allPresets = () => ({ ...PRESETS, ...saved() });
function presetChips() {
  const mine = saved();
  return Object.keys(allPresets()).map(n => `<span class="lpchip"><button class="mini" data-lp="${esc(n)}">${esc(n)}</button>${mine[n] ? `<button class="mini lpdel" data-lpdel="${esc(n)}" title="Delete this layout" aria-label="Delete ${esc(n)}">✕</button>` : ''}</span>`).join('');
}
function bindChips(box, after) {
  box.querySelectorAll('[data-lp]').forEach(b => b.onclick = () => { applyPreset(allPresets()[b.dataset.lp]); toast(`Layout: ${b.dataset.lp}`); after && after(); });
  box.querySelectorAll('[data-lpdel]').forEach(b => b.onclick = async () => {
    if (!await ask(`Delete the layout "${b.dataset.lpdel}"?`, { ok: 'Delete' })) return;
    const m = saved(); delete m[b.dataset.lpdel]; set('layouts', JSON.stringify(m)); renderPresets();
  });
}
function renderPresets() {
  const box = $('#lpList'); if (!box) return;
  box.innerHTML = presetChips();
  bindChips(box);
}
$('#lpSave').onclick = async () => {
  const n = await ask('Name for this layout (your current settings, including the margin):', { input: '' });
  if (!n || !n.trim()) return;
  const m = saved(); m[n.trim()] = current(); set('layouts', JSON.stringify(m)); renderPresets(); toast('Layout saved');
};
// Top bar button: a small menu of layouts
{
  const menu = document.createElement('div');
  menu.id = 'layoutMenu'; menu.className = 'popmenu'; menu.hidden = true;
  document.body.append(menu);
  $('#layoutBtn').onclick = e => {
    e.stopPropagation();
    if (!menu.hidden) { menu.hidden = true; return; }
    menu.innerHTML = `<p class="fine">Switch layout</p><div class="lpbox">${presetChips().replace(/<button class="mini lpdel"[^>]*>✕<\/button>/g, '')}</div><button class="mini" id="lpMore">Layout settings…</button>`;
    const r = $('#layoutBtn').getBoundingClientRect();
    menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - 240)) + 'px';
    menu.hidden = false;
    bindChips(menu, () => menu.hidden = true);
    $('#lpMore').onclick = () => { menu.hidden = true; $('#menuBtn').click(); setTimeout(() => $('#set-layout').scrollIntoView(), 50); };
  };
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== $('#layoutBtn')) menu.hidden = true; });
}

// ---- Settings controls
const CTRL = { barRow: ['#lyBarRow', 'one'], autoHide: ['#lyAutoHide', '0'], stCompact: ['#lyStCompact', '1'], palette: ['#lyPalette', 'bar'], fitText: ['#lyFitText', '0'], density: ['#lyDensity', 'comfortable'] };
function syncControls() {
  for (const [k, [sel, def]] of Object.entries(CTRL)) {
    const el = $(sel), v = get(k) ?? def;
    if (el.type === 'checkbox') el.checked = v === '1'; else el.value = v;
  }
}
for (const [k, [sel]] of Object.entries(CTRL)) {
  const el = $(sel);
  el.onchange = () => { set(k, el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value); apply(); };
}
$('#hand').addEventListener('change', () => placeTools());   // 'auto' follows your writing hand
$('#lyResetSize').onclick = () => { set('stW'); set('stH'); apply(); toast('Study panel back to its default size'); };

renderPresets();
apply();
requestAnimationFrame(fitBar);
// Re-check whenever the tools change width (tool switch shows Straight / text size, palette edits, fonts loading).
{ let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fitBar); }).observe($('#tools')); }
if (document.fonts) document.fonts.ready.then(fitBar);
