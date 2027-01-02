// Screen layout options (Settings → Device & layout), all per device in localStorage:
//   ib.barRow     'one' (default): the top bar stays one row (panel captions hidden) when it fits | 'wrap'
//   ib.autoHide   '1': the top bar slides away while you scroll down the page, back on scroll up / top edge
//   ib.stCompact  '1' (default): Study header in two short rows (tabs scroll sideways, icon-only buttons)
//   ib.stW, ib.stH  Study panel width (px, beside the page) / height (share of the screen, at the bottom),
//                 set by dragging its edge (#stGrip); removed = default size
//   ib.noteW, ib.noteH  the same for a sticky note or sermon beside the page (#ntGrip); ib.bothH, ib.bothW = Study's
//                 share when both are open (#ntSplit, between them)
//   ib.palette    'bar' (default) | 'auto' | 'left' | 'right': pen tools in the top bar or docked in a
//                 full-height pane beside the page (#floatTools, folded to a thin strip by ib.ftMin); 'auto' = the side away from your writing hand (ib.hand), so your hand doesn't cover it
//   ib.fitText    '1': with the margin hidden, the text column fills the width (no size cap; viewer.layout)
//   ib.density    'comfortable' (default) | 'compact': tighter panel lists (html[data-density])
// ⋯ More → Layout (#layoutBtn) opens the same options as a small menu for quick changes.
// (v100–v111 also had Read/Study/Write presets and saved layouts; removed in v112 with the device modes.)
// Phone mode (body.simple) keeps its own bar: no one-row, docked tools or auto-hide there.
import { $, on, emit, toast } from './core.js';

const KEYS = ['barRow', 'autoHide', 'stCompact', 'stW', 'stH', 'palette', 'fitText', 'density'];
const get = k => localStorage.getItem('ib.' + k);
const set = (k, v) => v == null || v === '' ? localStorage.removeItem('ib.' + k) : localStorage.setItem('ib.' + k, v);
const cl = document.body.classList, root = document.documentElement;
const simple = () => cl.contains('simple');

// Note panel sizes: setting, body class has-<setting>, CSS variable, unit.
const NOTE = [['noteW', 0, '--ntW', 'px'], ['noteH', 0, '--ntH', 'vh'], ['bothH', 0, '--bothH', 'vh'], ['bothW', 0, '--bothS', 'vw']];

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
  for (const [k, , v, unit] of NOTE) { const x = +get(k); x ? root.style.setProperty(v, x + unit) : root.style.removeProperty(v); cl.toggle('has-' + k, !!x); }
  placeTools();
  fitBar();
  syncControls();
  emit('resized');
}

// ---- one-row bar: falls back to wrapping when it doesn't fit
function fitBar() {
  if (!simple() && (cl.contains('searching') || document.activeElement === $('#q'))) return;   // the open search box hides the tools: measured once it closes ('barfit')
  cl.remove('barwrap', 'searchicon');
  if (!cl.contains('onerow') || simple()) return;
  const bar = $('#bar'), box = $('#searchForm');
  // Too little room left for a useful search box: a Search button that opens it across the bar (and short book names).
  if (box.offsetParent && box.offsetWidth < 150) cl.add('searchicon');
  if (bar.scrollWidth > bar.clientWidth + 1) { cl.remove('searchicon'); cl.add('barwrap'); }
}
addEventListener('resize', () => { apply(); });
on('barfit', fitBar);                                         // the search box closed
on('chapter', fitBar);                                        // the book's name changes the room

// ---- docked pen tools: #tools moves into #floatTools (handlers stay, they're bound by id)
const ft = document.createElement('aside');
ft.id = 'floatTools'; ft.hidden = true;
ft.innerHTML = '<button id="ftMin" class="ftmin" title="Fold the pen tools away (tap again to open)">⋯</button>';
document.body.append(ft);
$('#ftMin').onclick = () => { ft.classList.toggle('min'); localStorage.setItem('ib.ftMin', ft.classList.contains('min') ? '1' : '0'); placeTools(); };
ft.classList.toggle('min', get('ftMin') === '1');
function placeTools() {
  const p = get('palette'), side = p === 'auto' ? (localStorage.getItem('ib.hand') === 'left' ? 'right' : 'left') : p;
  const tools = $('#tools'), float = (side === 'left' || side === 'right') && !simple();
  ft.hidden = !float;
  ft.classList.toggle('left', side === 'left'); ft.classList.toggle('right', side !== 'left');
  if (float && tools.parentNode !== ft) ft.append(tools);
  if (!float && tools.parentNode !== $('#bar')) $('#bar').insertBefore(tools, $('#zoom'));
  // The page makes room for the pane (style.css --ptL / --ptR)
  const was = cl.value;
  cl.toggle('ptools', float); cl.toggle('ptleft', float && side === 'left'); cl.toggle('ptright', float && side !== 'left');
  cl.toggle('ptmin', float && ft.classList.contains('min'));
  if (cl.value !== was) emit('resized');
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

// ---- the same for the note panel (sticky note or sermon): its edge toward the page, and with Study open too, the
// line between the two. Then Study's own edge moves both, since they share it.
const sharing = () => !simple() && ((cl.contains('docked') && cl.contains('notedock')) || (cl.contains('docked-bottom') && cl.contains('notedock-bottom')));
{
  const clamp = (v, a, b) => Math.round(Math.min(b, Math.max(a, v)) * 10) / 10;
  const EDGE = { side: e => ['noteW', Math.round(clamp(innerWidth - e.clientX, 280, innerWidth - 280))], bottom: e => ['noteH', clamp((1 - e.clientY / innerHeight) * 100, 20, 80)] };
  const SPLIT = { side: e => ['bothH', clamp((1 - e.clientY / innerHeight) * 100, 15, 75)], bottom: e => ['bothW', clamp((1 - e.clientX / innerWidth) * 100, 25, 75)] };
  const wire = (grip, pick, only = () => true) => {
    let on = false, last = null, raf = 0;
    grip.addEventListener('pointerdown', e => {
      if (!only()) return;
      e.preventDefault(); e.stopImmediatePropagation(); try { grip.setPointerCapture(e.pointerId); } catch (x) {}
      on = true; last = null;
    }, true);
    grip.addEventListener('pointermove', e => {
      if (!on) return;
      last = pick[cl.contains('notedock') ? 'side' : 'bottom'](e);
      const [k, v] = last, n = NOTE.find(x => x[0] === k);
      root.style.setProperty(n[2], v + n[3]); cl.add('has-' + k);
      if (k === 'noteW') document.body.style.setProperty('--noteW', v + 'px');   // the page's edge follows (notes.js sets it otherwise)
      cancelAnimationFrame(raf); raf = requestAnimationFrame(() => emit('resized'));
    });
    const end = () => { if (!on) return; on = false; if (last) set(last[0], last[1]); emit('resized'); };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
    grip.addEventListener('dblclick', () => { if (!only()) return; for (const k of new Set(Object.values(pick).map(f => f({ clientX: 0, clientY: 0 })[0]))) set(k); apply(); dispatchEvent(new Event('resize')); });
  };
  const add = (id, title, el) => { const g = document.createElement('div'); g.id = id; g.className = 'ntgrip'; g.title = title; $(el).append(g); return g; };
  wire(add('ntGrip', 'Drag to resize the panel (double-tap: default size)', '#note'), EDGE);
  wire(add('ntSplit', 'Drag to share the space between the note and Study (double-tap: default)', '#study'), SPLIT);   // on Study, which lies above the note
  wire($('#stGrip'), EDGE, sharing);
}

// ---- top bar Layout button: the options below as a small menu (phone: only the ones that apply there)
{
  const menu = document.createElement('div');
  menu.id = 'layoutMenu'; menu.className = 'popmenu'; menu.hidden = true;
  document.body.append(menu);
  const QUICK = [['palette', 'Pen tools', 1], ['autoHide', 'Hide the bar while reading', 1], ['barRow', 'Top bar', 1], ['fitText', 'Fit text to width', 0], ['density', 'Density', 0]];
  const render = () => {
    menu.innerHTML = '<p class="fine">Quick layout changes</p>' + QUICK.filter(q => !(q[2] && simple())).map(([k, label]) => {
      const src = $(CTRL[k][0]);
      return `<label class="qrow"><span>${label}</span>${src.type === 'checkbox' ? `<input type="checkbox" class="switch" data-q="${k}">` : `<select data-q="${k}">${src.innerHTML}</select>`}</label>`;
    }).join('') + '<button class="mini" id="lpMore">All layout settings…</button>';
    menu.querySelectorAll('[data-q]').forEach(el => {
      const src = $(CTRL[el.dataset.q][0]);
      if (el.type === 'checkbox') el.checked = src.checked; else el.value = src.value;
      el.onchange = () => { if (el.type === 'checkbox') src.checked = el.checked; else src.value = el.value; src.dispatchEvent(new Event('change')); };
    });
    $('#lpMore').onclick = () => { menu.hidden = true; $('#menuBtn').click(); setTimeout(() => $('#set-layout').scrollIntoView(), 50); };
  };
  $('#layoutBtn').onclick = e => {
    e.stopPropagation();
    if (!menu.hidden) { menu.hidden = true; return; }
    render();
    menu.hidden = false;
    const r = ($('#layoutBtn').offsetParent ? $('#layoutBtn') : $('#moreBtn')).getBoundingClientRect();
    menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
  };
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#layoutBtn')) menu.hidden = true; });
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
$('#lyResetSize').onclick = () => { for (const k of ['stW', 'stH', ...NOTE.map(n => n[0])]) set(k); apply(); dispatchEvent(new Event('resize')); toast('Panels back to their default sizes'); };

apply();
requestAnimationFrame(fitBar);
// Re-check whenever the tools change width (tool switch shows Straight / text size, palette edits, fonts loading).
{ let raf = 0; new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fitBar); }).observe($('#tools')); }
if (document.fonts) document.fonts.ready.then(fitBar);
