// Toolbar, menu, book picker, keyboard shortcuts, backup export/import.
import { $, B, ANDROID, NT_START, st, prefs, marginHidden, ask, on, emit, inkColor, PEN_COLORS, HL_COLORS, DEFAULT_PEN, DEFAULT_HL, WIDTHS, HL_WIDTHS, SPLIT, show, toast, thumb, refName, esc, pickDevice, simpleOn, DEVICE_NAMES, ABBR } from './core.js';
import { styleText, editActive, textTap } from './textboxes.js';
import { allRecords, putRecords } from './store.js';
import { open, step, setZoom, setLock, setMode, pages, saveAll, back, forward, pageAtPoint, scroller } from './viewer.js';
import { loadMarks, marks, saveMarks } from './marks.js';
import { loadNotebooks } from './notebooks.js';
import { closeNote, noteTap } from './notes.js';
import { undo, redo } from './ink.js';
import { BUTTONS, placeOf, showAllTools, iconOf } from './custom.js';
import { hasSelection, deleteSelection, clear as clearLasso } from './lasso.js';

// ---- tools
// Pen and highlighter colors are pairs (same place in the two palettes): switching tools keeps the pair.
let inkKind = null;
function keepPair(t) {
  const kind = t === 'hl' ? 'hl' : t === 'pen' || t === 'text' ? 'pen' : null;   // text boxes use the pen color
  if (!kind) return;
  if (inkKind && inkKind !== kind) {
    const i = (inkKind === 'hl' ? HL_COLORS : PEN_COLORS).indexOf(st.color[inkKind]), c = (kind === 'hl' ? HL_COLORS : PEN_COLORS)[i];
    if (c && c !== st.color[kind]) { st.color[kind] = c; prefs(); }
  }
  inkKind = kind;
}
export function setTool(t) {
  if (t === 'pen' && !document.body.classList.contains('tablet')) t = 'hl';   // phone and computer have no pen
  keepPair(t);
  st.tool = t;
  document.body.dataset.tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  if (t !== 'text' && document.activeElement && document.activeElement.closest && document.activeElement.closest('.tb')) document.activeElement.blur();
  renderSwatches();
  emit('tool', t);
}
$('#penClick').value = localStorage.getItem('ib.penClick') || 'double';
$('#penClick').onchange = e => localStorage.setItem('ib.penClick', e.target.value);
$('#penClickRow').hidden = !ANDROID;                          // other systems: holding the button erases
// Click or double-click of the pen's button in the air (ink.js): the eraser, and back to the tool before it.
const TOOL_NAMES = { pen: 'Pen', hl: 'Highlighter', lasso: 'Lasso', text: 'Text box', note: 'Sticky note' };
let before = null;
on('tool', t => { if (t !== 'erase') before = t; });
on('penDouble', () => {
  if (st.readOnly || document.body.classList.contains('viewonly')) return;
  const t = st.tool === 'erase' ? before || 'pen' : 'erase';
  setTool(t); toast(t === 'erase' ? 'Eraser' : TOOL_NAMES[st.tool]);
});
function renderSwatches() {
  const kind = st.tool === 'hl' ? 'hl' : 'pen';
  const box = $('#swatches');
  box.innerHTML = '';
  // Controls a tool doesn't use go invisible but keep their space, so nothing shifts when you switch tools.
  const vis = (el, on) => { el.style.visibility = on ? '' : 'hidden'; el.inert = !on; };
  vis(box, st.tool === 'pen' || st.tool === 'hl' || st.tool === 'text');
  for (const c of (kind === 'hl' ? HL_COLORS : PEN_COLORS)) {
    const b = document.createElement('button');
    b.className = 'sw' + (st.color[kind] === c ? ' on' : '');
    b.style.background = inkColor(c, kind === 'hl'); b.title = marks.colors[c] || 'Color';
    b.onpointerdown = e => e.preventDefault();             // keep a text box focused
    b.onclick = () => {
      const was = st.color[kind];
      st.color[kind] = c; prefs(); renderSwatches(); editActive(t => t.c = c);
      if (was !== c && marks.colors[c] && localStorage.getItem('ib.keyToast') !== '0') toast(marks.colors[c]);   // the color key: what this color means
    };
    box.append(b);
  }
  // The pen and highlighter palettes can differ in length: keep the longer one's room.
  for (let i = Math.max(HL_COLORS.length, PEN_COLORS.length) - box.children.length; i > 0; i--) {
    const gap = document.createElement('button'); gap.className = 'sw swgap'; gap.disabled = true; gap.setAttribute('aria-hidden', 'true'); box.append(gap);
  }
  // Thickness: three sizes, one tap each (pen and highlighter keep their own).
  const wbox = $('#widths'), hl = st.tool === 'hl';
  vis(wbox, st.tool === 'pen' || hl);
  wbox.innerHTML = '';
  (hl ? HL_WIDTHS : WIDTHS).forEach((w, i) => {
    const b = document.createElement('button');
    b.className = 'wd' + ((hl ? st.hlWidth : st.width) === w ? ' on' : '');
    b.title = ['Thin', 'Medium', 'Thick'][i];
    b.innerHTML = `<i style="width:${hl ? 6 + i * 4 : 4 + i * 3}px;height:${hl ? 6 + i * 4 : 4 + i * 3}px${hl ? ';border-radius:2px;background:' + inkColor(st.color.hl, true) : ''}"></i>`;
    b.onclick = () => { if (hl) st.hlWidth = w; else st.width = w; prefs(); renderSwatches(); };
    wbox.append(b);
  });
  vis($('#tsize'), st.tool === 'text');
  vis($('#straight'), hl);
  $('#straight').classList.toggle('on', st.hlStraight);
  $('#tsize').value = st.tsize;
}
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('#tsize').onchange = () => { st.tsize = +$('#tsize').value; prefs(); editActive(t => t.s = st.tsize); };
$('#straight').onclick = () => { st.hlStraight = !st.hlStraight; prefs(); renderSwatches(); };
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#zoomIn').onclick = () => setZoom(st.zoom * 1.25);
$('#zoomOut').onclick = () => setZoom(st.zoom / 1.25);
$('#zoomPct').onclick = () => setZoom(1);
// Hide / show the notes margin: the text column fills the screen; margin ink stays saved, just out of view.
function marginUI() {
  const b = $('#marginBtn');
  const h = marginHidden();
  b.classList.toggle('on', h); b.setAttribute('aria-pressed', h);
  b.title = h ? 'Show the notes margin' : 'Hide the notes margin (more room for the Bible text)';
}
on('notebook', () => { marginUI(); emit('resized'); });   // "Just read" starts with the margin hidden
$('#marginBtn').onclick = () => {
  const sc = $('#scroll'), y = sc.scrollTop / st.k;
  if (st.readOnly) st.readMargin = !st.readMargin; else { st.noMargin = !st.noMargin; prefs(); }
  marginUI();
  emit('resized');
  sc.scrollTop = y * st.k; sc.scrollLeft = 0;
};
marginUI();
$('#fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});

// ---- menu settings
export function applySide() {
  document.body.classList.toggle('side-right', st.side === 'right');
  for (const p of pages) { p.placeAll(); for (const t of p.texts) styleText(p, t); }
  emit('side');
}
$('#marginSide').value = st.side;
$('#marginSide').onchange = () => {
  const crossing = pages.reduce((n, p) => n + p.strokes.filter(s => !s.z && s.bb[0] < SPLIT && s.bb[2] > SPLIT).length, 0);
  st.side = $('#marginSide').value; prefs(); applySide();
  if (crossing) toast(`${crossing} older stroke${crossing === 1 ? '' : 's'} cross the column line and may look off`);
};
$('#contain').checked = st.contain;
$('#contain').onchange = () => { st.contain = $('#contain').checked; prefs(); };
$('#lockZoom').checked = st.lock;
$('#lockZoom').onchange = () => setLock($('#lockZoom').checked);
// ---- device mode: tablet, phone or computer (Settings #device, ib.device; core.js pickDevice)
// body.tablet / body.simple (phone; the old name, used all over style.css) / body.computer, and data-device.
// Phone: the finger highlights (body.fingerink: scroll strip, two-finger scroll in ink.js), no pen, the
// right-hand bar buttons move into ⋯ More. Computer: no pen. Tablet: everything, finger scrolls.
{
  const body = document.body, sel = $('#device'), railSel = $('#railSide');
  const detect = () => pickDevice({ short: Math.min(screen.width, screen.height), fine: matchMedia('(pointer: fine)').matches, hover: matchMedia('(hover: hover)').matches });
  const applyDevice = () => {
    const pref = localStorage.getItem('ib.device') || 'auto', d = pref === 'auto' ? detect() : pref, was = body.dataset.device;
    sel.value = pref; sel.options[0].textContent = `Automatic (${DEVICE_NAMES[detect()]})`;
    body.dataset.device = d;
    body.classList.toggle('tablet', d === 'tablet');
    body.classList.toggle('simple', d === 'phone');
    body.classList.toggle('computer', d === 'computer');
    const view = d === 'phone' && localStorage.getItem('ib.viewOnly') === '1';   // the View button: nothing gets marked, one finger scrolls
    body.classList.toggle('viewonly', view);
    body.classList.toggle('fingerink', d === 'phone' && !view);
    $('#viewBtn').classList.toggle('on', view); $('#viewBtn').setAttribute('aria-pressed', view);
    if (d !== 'tablet' && st.tool === 'pen') setTool('hl');
    if (was && was !== d) { dispatchEvent(new Event('resize')); emit('device', d); }
  };
  sel.onchange = () => { localStorage.setItem('ib.device', sel.value); applyDevice(); toast(`Set up for: ${DEVICE_NAMES[body.dataset.device]}`); };
  $('#viewBtn').onclick = () => {
    const on = !body.classList.contains('viewonly');
    localStorage.setItem('ib.viewOnly', on ? '1' : '0');
    clearLasso(); if (document.activeElement && document.activeElement.closest('.tb')) document.activeElement.blur();
    applyDevice(); dispatchEvent(new Event('resize'));
    toast(on ? 'View only: one finger scrolls, nothing gets marked' : 'Highlighting is on');
  };
  for (const q of ['(pointer: fine)', '(hover: hover)']) matchMedia(q).addEventListener('change', applyDevice);
  const applyRail = () => { const v = localStorage.getItem('ib.rail') || 'right'; railSel.value = v; $('#scrollRail').classList.toggle('left', v === 'left'); body.classList.toggle('railleft', v === 'left'); dispatchEvent(new Event('resize')); };
  railSel.onchange = () => { localStorage.setItem('ib.rail', railSel.value); applyRail(); };
  $('#searchBtn').onclick = () => {
    if ($('#results').hidden) { emit('searchopen'); if (!$('#results').hidden) { body.classList.add('searching'); return; } }   // last search is back: no focus, so the keyboard doesn't cover it
    const on = body.classList.toggle('searching'); if (on) $('#q').focus();
  };
  const shut = () => { body.classList.remove('searching'); if (document.activeElement === $('#q')) $('#q').blur(); emit('barfit'); };
  $('#q').addEventListener('blur', () => setTimeout(() => { if (document.activeElement === $('#q')) return; if (!$('#q').value || !body.classList.contains('simple')) shut(); }, 200));
  document.addEventListener('pointerdown', e => { if ((body.classList.contains('searching') || document.activeElement === $('#q')) && !body.classList.contains('simple') && !e.target.closest('#searchForm, #searchBtn')) shut(); }, true);   // the page keeps focus where it was, so a tap there wouldn't close it
  // Results closed (a verse was opened, or ✕): the search box folds away with them, unless you're typing in it.
  new MutationObserver(() => { if ($('#results').hidden && body.classList.contains('searching') && document.activeElement !== $('#q')) shut(); }).observe($('#results'), { attributes: true, attributeFilter: ['hidden'] });
  $('#searchForm').addEventListener('submit', () => setTimeout(() => { $('#q').blur(); shut(); }, 0));
  applyDevice(); applyRail();
  on('setup', () => { applyDevice(); marginUI(); });         // a starting layout was picked (presets.js)

  // ⋯ More lists every button you keep there (custom.js BUTTONS). The buttons stay in the page, hidden by CSS; the menu
  // items click them, so every handler keeps working.
  const NAMES = { zoomPct: () => `Fit width (zoom ${$('#zoomPct').textContent})`, fs: () => document.fullscreenElement ? 'Exit full screen' : 'Full screen', imgBtn: () => 'Add a picture',
    nbBtn: () => `Translation: ${$('#nbBtn').firstChild.textContent.trim()}`, menuBtn: () => 'Settings', viewBtn: () => 'View only' };
  const menu = document.createElement('div');
  menu.id = 'moreMenu'; menu.className = 'popmenu'; menu.hidden = true; menu.setAttribute('role', 'menu');
  document.body.append(menu);
  const INK = ['pen', 'hl', 'erase', 'lasso', 'text', 'note', 'colors', 'widths', 'undo'];
  let real = [];                                             // the real control behind each menu item
  const item = (b, name) => {
    const icon = b.id === 'nbBtn' ? '▾' : iconOf(b);
    const label = NAMES[b.id] ? NAMES[b.id]() : b.dataset.tool ? name : (b.querySelector('span') || {}).textContent || b.getAttribute('aria-label');
    return `<button role="menuitem" data-more="${real.push(b) - 1}"${b.classList.contains('on') ? ' class="on"' : ''}><i>${icon}</i>${esc(label)}</button>`;
  };
  // Colors and sizes show as they are in the bar, when the tool in use has them.
  const strip = sels => {
    const els = sels.flatMap(s => [...document.querySelectorAll(s)]).filter(b => !b.disabled && !b.closest('[style*="hidden"]'));
    return els.length ? `<div class="mrow">${els.map(b => { const c = b.cloneNode(true); c.removeAttribute('id'); c.dataset.more = real.push(b) - 1; return c.outerHTML; }).join('')}</div>` : '';
  };
  const fill = () => {
    const phone = body.classList.contains('simple'), has = c => body.classList.contains(c), noInk = !has('sermontab') && (st.readOnly || has('viewonly'));
    real = [];
    menu.innerHTML = BUTTONS.filter(b => placeOf(b, phone) === 'more').map(b => {
      const k = b[0];
      if ((noInk && (INK.includes(k) || k === 'img')) || (k === 'pen' && !has('tablet')) || (k === 'tabs' && has('hastabs')) || (k === 'view' && st.readOnly)) return '';
      if (k === 'colors') return strip(['#swatches .sw']);
      if (k === 'widths') return strip(['#widths .wd', '#straight', '#tsize']);
      return (b[5] || [b[2]]).map(s => $(s)).filter(x => !x.disabled).map(x => item(x, b[1])).join('');
    }).join('') + (simpleOn() ? '<button role="menuitem" class="mpick" data-all>Show all tools</button>' : '') + '<button role="menuitem" class="mpick" data-pick>Choose buttons…</button>';
    menu.querySelectorAll('select').forEach(s => { s.value = real[s.dataset.more].value; });
  };
  $('#moreBtn').onclick = e => {
    e.stopPropagation();
    if (!menu.hidden) { menu.hidden = true; return; }
    fill();
    const r = $('#moreBtn').getBoundingClientRect();
    menu.hidden = false;
    menu.style.top = r.bottom + 4 + 'px'; menu.style.maxHeight = innerHeight - r.bottom - 12 + 'px';
    menu.style.left = Math.max(8, r.right - menu.offsetWidth) + 'px';
  };
  menu.onclick = e => {
    if (e.target.closest('[data-all]')) { menu.hidden = true; return showAllTools(); }
    if (e.target.closest('[data-pick]')) {
      menu.hidden = true; $('#menuBtn').click();
      if ($('#barPick').hidden) $('#barPickBtn').click();
      return void setTimeout(() => $('#barPickBtn').closest('.set-row').scrollIntoView({ block: 'start' }), 50);
    }
    const b = e.target.closest('button[data-more]'); if (!b) return;
    menu.hidden = true; real[b.dataset.more].click();
  };
  menu.onchange = e => { const s = e.target.closest('select[data-more]'); if (!s) return; const r = real[s.dataset.more]; r.value = s.value; r.dispatchEvent(new Event('change')); menu.hidden = true; };
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#moreBtn')) menu.hidden = true; });
}
// Thumb eraser. Toggle mode (default): each press switches the eraser on or off. Hold mode: the pen erases
// while a finger holds the button. Touch is read from touch events (they keep coming with a palm on the
// page, where pointer events can be cancelled), and it reacts on the press, not the release. The pen can
// tap it too (Galaxy tablets ignore fingers while the S Pen is near the screen).
{
  const btn = $('#thumbErase'), sel = $('#thumbSide'), modeSel = $('#thumbMode');
  const def = matchMedia('(pointer: coarse)').matches ? 'left' : 'off';
  const place = () => { const v = localStorage.getItem('ib.thumb') || def; sel.value = v; btn.hidden = v === 'off'; btn.classList.toggle('right', v === 'right'); };
  sel.onchange = () => { localStorage.setItem('ib.thumb', sel.value); place(); };
  on('thumbplace', place);                                   // a saved layout was picked (presets.js)
  place();
  const mode = () => localStorage.getItem('ib.thumbMode') || 'toggle';
  modeSel.value = mode();
  modeSel.onchange = () => { localStorage.setItem('ib.thumbMode', modeSel.value); release(); };
  let prevTool = 'pen';
  const toggle = () => { if (st.tool === 'erase') setTool(prevTool === 'erase' ? 'pen' : prevTool); else { prevTool = st.tool; setTool('erase'); } };
  const release = () => { thumb.held = false; btn.classList.remove('held'); };
  btn.addEventListener('touchstart', e => {
    e.preventDefault();                                     // no mouse emulation, no double handling
    if (mode() === 'hold') { thumb.held = true; thumb.used = false; btn.classList.add('held'); } else toggle();
  }, { passive: false });
  const touchEnd = e => { if (!e.targetTouches.length) release(); };
  btn.addEventListener('touchend', touchEnd); btn.addEventListener('touchcancel', touchEnd);
  btn.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; e.preventDefault(); toggle(); });   // pen or mouse: always a toggle
  btn.addEventListener('contextmenu', e => e.preventDefault());
  on('tool', t => btn.classList.toggle('on', t === 'erase'));
}
$('#fingerVerse').checked = localStorage.getItem('ib.fingerVerse') !== '0';
$('#fingerVerse').onchange = () => localStorage.setItem('ib.fingerVerse', $('#fingerVerse').checked ? '1' : '0');
$('#hlSnap').checked = localStorage.getItem('ib.hlSnap') !== '0';
$('#hlSnap').onchange = () => localStorage.setItem('ib.hlSnap', $('#hlSnap').checked ? '1' : '0');
$('#hlWords').checked = localStorage.getItem('ib.hlWords') !== '0';
$('#hlWords').onchange = () => localStorage.setItem('ib.hlWords', $('#hlWords').checked ? '1' : '0');
{ const v = localStorage.getItem('ib.scribble'); $('#scribbleErase').value = v === '0' ? 'off' : v === 'loose' ? 'loose' : 'strict'; }
$('#scribbleErase').onchange = () => localStorage.setItem('ib.scribble', { off: '0', loose: 'loose', strict: 'strict' }[$('#scribbleErase').value]);

// ---- keys
const body0 = document.body.classList;
addEventListener('keydown', e => {
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); return back(); }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); return forward(); }
  if (e.key === 'Escape') { clearLasso(); document.querySelectorAll('.modal:not(.astab), #reading:not(.astab), #stuff:not(.astab)').forEach(m => m.hidden = true); if (document.activeElement) document.activeElement.blur(); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); return setZoom(st.zoom * 1.25); }
  if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); return setZoom(st.zoom / 1.25); }
  if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); return setZoom(1); }
  if (e.target.matches('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (e.key === 'p') { if (document.body.classList.contains('tablet')) setTool('pen'); }
  else if (e.key === 'h') setTool('hl');
  else if (e.key === 'e') setTool('erase');
  else if (e.key === 't') setTool('text');
  else if (e.key === 'n') setTool('note');
  else if (e.key === 'l') setTool('lasso');
  else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSelection()) deleteSelection();
  else if (body0.contains('viewtab')) return;                  // the arrows belong to what's on screen
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
});

// ---- modals & drawers
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => {
  show(b.dataset.close, false);
});
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m && !m.classList.contains('astab')) m.hidden = true; }));
$('#menuBtn').onclick = () => show('menu');
// Full screen / sidebar switch for Reading (full by default) and My Stuff (sidebar by default).
for (const b of document.querySelectorAll('[data-full]')) {
  const id = b.dataset.full, key = 'ib.full.' + id, el = $('#' + id);
  el.classList.toggle('full', (localStorage.getItem(key) ?? (id === 'reading' ? '1' : '0')) === '1');
  b.onclick = () => { const on = el.classList.toggle('full'); localStorage.setItem(key, on ? '1' : '0'); };
}
// Their buttons light up while the panel is open, like Study's, however it was opened or closed.
for (const [id, btn] of [['reading', '#readBtn'], ['stuff', '#stuffBtn']]) {
  const mark = () => $(btn).classList.toggle('on', !$('#' + id).hidden);
  new MutationObserver(mark).observe($('#' + id), { attributes: true, attributeFilter: ['hidden'] });
  mark();
}
// Settings screen: the section list (sidebar, or chips on phones) jumps to a section and follows the scroll.
{
  const nav = $('#setNav'), main = $('#setMain'), secs = [...main.querySelectorAll('.set-sec')];
  nav.innerHTML = secs.map(s => `<button data-sec="${s.id}">${esc(s.dataset.title)}</button>`).join('');
  let lockTo = null, lockT = 0;
  const mark = () => {
    if (lockTo) { for (const b of nav.children) b.classList.toggle('on', b.dataset.sec === lockTo); return; }
    const y = main.scrollTop + 40;
    let cur = secs[0];
    for (const s of secs) if (s.offsetTop <= y) cur = s;
    if (main.scrollTop + main.clientHeight >= main.scrollHeight - 4) cur = secs.at(-1);
    for (const b of nav.children) {
      const on = b.dataset.sec === cur.id;
      if (on && !b.classList.contains('on') && nav.scrollWidth > nav.clientWidth) b.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      b.classList.toggle('on', on);
    }
  };
  nav.onclick = e => {
    const b = e.target.closest('[data-sec]'); if (!b) return;
    lockTo = b.dataset.sec; mark();                         // the tapped section stays marked while it scrolls there
    clearTimeout(lockT); lockT = setTimeout(() => { lockTo = null; }, 900);
    main.scrollTo({ top: $('#' + b.dataset.sec).offsetTop - 8, behavior: 'smooth' });
  };
  main.addEventListener('scroll', mark, { passive: true });
  new MutationObserver(() => { if (!$('#menu').hidden) mark(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });

  // Find a setting: every word must appear in a row (its text, option names, tooltip) or its section title.
  // Units are a card's direct children (rows, notes, button rows, folded extras); cards, sub-headings,
  // sections and nav chips with nothing left are hidden too.
  const find = $('#setFind'), FOLD = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const alias = { dark: 'theme', night: 'theme', color: 'colour palette', size: 'width', hand: 'handed', left: 'handed', keyboard: 'shortcut',
    toolbar: 'bar', sync: 'cloud account', backup: 'backup export', font: 'text size', notes: 'note' };
  const textOf = el => FOLD(el.textContent + ' ' + [...el.querySelectorAll('[title],[aria-label],[placeholder]')].map(x => x.title + ' ' + (x.getAttribute('aria-label') || '') + ' ' + (x.placeholder || '')).join(' '));
  let empty = null;
  const run = () => {
    const words = FOLD(find.value).split(/\s+/).filter(Boolean);
    const hit = t => words.every(w => t.includes(w) || (alias[w] || '').split(' ').some(a => a && t.includes(a)));
    main.querySelectorAll('.sfhide').forEach(x => x.classList.remove('sfhide'));
    main.querySelectorAll('details[data-sfopen]').forEach(d => { d.open = false; delete d.dataset.sfopen; });
    let shown = 0;
    if (words.length) for (const s of secs) {
      const title = FOLD(s.dataset.title || '');
      if (hit(title)) { shown++; continue; }                     // section name matches: show it all
      let any = false;
      for (const card of s.querySelectorAll('.set-card')) {
        let n = 0;
        const pv = card.previousElementSibling, sub = pv && pv.tagName === 'H3' ? FOLD(pv.textContent) : '';   // its sub-heading counts too
        for (const u of card.children) {
          if (hit(title + ' ' + sub + ' ' + textOf(u))) { n++; if (u.tagName === 'DETAILS' && !u.open) { u.open = true; u.dataset.sfopen = '1'; } }
          else u.classList.add('sfhide');
        }
        if (!n) card.classList.add('sfhide'); else any = true;
        shown += n;
      }
      s.querySelectorAll('h3').forEach(h => { const c = h.nextElementSibling; if (!c || c.classList.contains('sfhide')) h.classList.add('sfhide'); });
      if (!any) s.classList.add('sfhide');
    }
    for (const b of nav.children) b.classList.toggle('sfhide', $('#' + b.dataset.sec).classList.contains('sfhide'));
    if (!empty) { empty = document.createElement('p'); empty.className = 'fine sfempty'; main.prepend(empty); }
    empty.hidden = !words.length || shown > 0;
    empty.textContent = `No setting matches “${find.value.trim()}”.`;
    main.scrollTop = 0; mark();
  };
  find.oninput = run;
  find.onkeydown = e => { if (e.key === 'Escape' && find.value) { e.stopPropagation(); find.value = ''; run(); } };
  // clear the search each time Settings opens
  new MutationObserver(() => { if ($('#menu').hidden && find.value) { find.value = ''; run(); } }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
}
$('#helpBtn').onclick = () => { show('menu', false); show('help'); };

// ---- book / chapter picker
$('#nav').onclick = () => { pickBooks(); show('picker'); };
// Books screen: compact tiles (abbreviation + chapter count), colored by genre (GENRES, first book code of each
// run; colors .gn-<key> in style.css, light and dark). Full name in the tooltip / for screen readers.
const GENRES = [['law', 'Law', 'GEN'], ['hist', 'History', 'JOS'], ['wis', 'Wisdom and poetry', 'JOB'], ['maj', 'Major prophets', 'ISA'],
  ['min', 'Minor prophets', 'HOS'], ['gosp', 'Gospels', 'MAT'], ['hist', 'History', 'ACT'], ['paul', 'Paul\'s letters', 'ROM'],
  ['gen', 'General letters', 'HEB'], ['maj', 'Prophecy', 'REV']];
const genreOf = i => { let g = GENRES[0]; for (const x of GENRES) if (B.findIndex(b => b.code === x[2]) <= i) g = x; return g; };
function pickBooks() {
  $('#pickTitle').textContent = 'Books';
  const seen = new Set(), legend = GENRES.filter(([k]) => !seen.has(k) && seen.add(k))
    .map(([k, label]) => `<button class="gkey gn-${k}" data-g="${k}" aria-pressed="false">${label === 'Major prophets' ? 'Prophets / prophecy' : label}</button>`).join('');
  const tile = (b, i) => { const [k, label] = genreOf(i); return `<button data-b="${i}" class="btile gn-${k}${i === st.b ? ' cur' : ''}" title="${esc(b.name)} · ${label} · ${b.ch.length} chapter${b.ch.length === 1 ? '' : 's'}" aria-label="${esc(b.name)}"><b>${ABBR[b.code] || esc(b.name)}</b><i>${b.ch.length}</i></button>`; };
  $('#pickBody').innerHTML = `<div class="glegend">${legend}</div>` +
    `<h4>Old Testament</h4><div class="bgrid">${B.slice(0, NT_START).map(tile).join('')}</div>` +
    `<h4>New Testament</h4><div class="bgrid">${B.slice(NT_START).map((b, i) => tile(b, i + NT_START)).join('')}</div>`;
  $('#pickBody').querySelectorAll('[data-b]').forEach(el => el.onclick = () => pickChapter(+el.dataset.b));
  // The key: hover (or tap, which sticks until tapped again) shows which books are in that genre; the rest fade.
  const body = $('#pickBody'), keys = body.querySelectorAll('[data-g]');
  let pinned = null;
  const mark = g => {
    body.classList.toggle('gfocus', !!g);
    body.querySelectorAll('.btile').forEach(t => t.classList.toggle('gon', !!g && t.classList.contains('gn-' + g)));
    keys.forEach(k => k.classList.toggle('gon', k.dataset.g === g));
  };
  keys.forEach(k => {
    k.onpointerenter = e => { if (e.pointerType === 'mouse') mark(k.dataset.g); };
    k.onpointerleave = e => { if (e.pointerType === 'mouse') mark(pinned); };
    k.onfocus = () => mark(k.dataset.g); k.onblur = () => mark(pinned);
    k.onclick = () => { pinned = pinned === k.dataset.g ? null : k.dataset.g; keys.forEach(x => x.setAttribute('aria-pressed', x.dataset.g === pinned)); mark(pinned); };
  });
}
function pickChapter(b) {
  if (B[b].ch.length === 1) return pickVerse(b, 0, false);
  $('#pickTitle').textContent = B[b].name;
  $('#pickBody').innerHTML = `<button class="pback">‹ Books</button><div class="grid nums gn-${genreOf(b)[0]}">${B[b].ch.map((_, i) => `<button data-c="${i}">${i + 1}</button>`).join('')}</div>`;
  $('#pickBody').querySelector('.pback').onclick = pickBooks;
  $('#pickBody').querySelectorAll('[data-c]').forEach(el => el.onclick = () => pickVerse(b, +el.dataset.c, true));
}
// Third step: a verse, or the whole chapter from the top.
function pickVerse(b, c, back) {
  const vs = new Set();
  for (const [, html] of B[b].ch[c]) for (const m of String(html).matchAll(/data-v="(\d+)"/g)) vs.add(+m[1]);
  const list = [...vs].sort((x, y) => x - y);
  $('#pickTitle').textContent = refName(b, c);
  $('#pickBody').innerHTML = `<div class="prow">${back ? '<button class="pback">‹ Chapters</button>' : '<button class="pback">‹ Books</button>'}
      <button class="pchap">Go to the start of ${esc(refName(b, c))}</button></div>
    <h4>Or pick a verse</h4><div class="grid nums gn-${genreOf(b)[0]}">${list.map(v => `<button data-v="${v}">${v}</button>`).join('')}</div>`;
  $('#pickBody').querySelector('.pback').onclick = () => back ? pickChapter(b) : pickBooks();
  $('#pickBody').querySelector('.pchap').onclick = () => { show('picker', false); open(b, c); };
  $('#pickBody').querySelectorAll('[data-v]').forEach(el => el.onclick = () => { show('picker', false); open(b, c, +el.dataset.v); });
}

// ---- backup
$('#exportBtn').onclick = async () => {
  await saveAll();
  const all = await allRecords();
  for (const k of Object.keys(all)) if (k.startsWith('_hw/')) delete all[k];   // handwriting index: rebuilt on any device
  const blob = new Blob([JSON.stringify({ app: 'Scribble', exported: new Date().toISOString(), chapters: all })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Scribble notes ${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const n = Object.keys(all).length;
  toast(`Exported ${n} chapter${n === 1 ? '' : 's'} of notes`);
  import('./backup.js').then(m => m.noteExported());
};
// Olive Tree notes export (CSV): olivetree.js, loaded only when used.
$('#otFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const { importOliveTree } = await import('./olivetree.js');
    const r = await importOliveTree(f);
    if (!r) return;
    const sk = r.skipped, notes = [];
    if (sk.log) notes.push(`${sk.log} reading log entries (not imported)`);
    if (sk.sermon) notes.push(`${sk.sermon} church services (bring sermons in with My Stuff → Sermons → Import…)`);
    if (sk.noref) notes.push(`${sk.noref} notes with no Bible reference`);
    if (sk.badref.length) notes.push(`unreadable references: ${sk.badref.join(', ')}`);
    if (r.miss.length) notes.push(`highlights whose verses weren't found: ${r.miss.join(', ')}`);
    ask(`Imported ${r.hl} highlights and ${r.notes} notes, ${r.tags} tags and ${r.ribbons} ribbons.${r.dup ? ` ${r.dup} were repeats or already here.` : ''}${notes.length ? ' Skipped: ' + notes.join('; ') + '.' : ''}`, { alert: true });
  } catch (err) { ask('Olive Tree import failed: ' + err.message, { alert: true }); }
};
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!['Scribble', 'InkBible'].includes(j.app) || !j.chapters) throw new Error('not a Scribble backup');
    const keys = Object.keys(j.chapters);
    if (!(await ask(`Import notes for ${keys.length} chapter(s)? Chapters in the file replace the same chapters here.`, { ok: 'Import' }))) return;
    await saveAll();
    closeNote();
    await putRecords(j.chapters);
    await loadMarks();
    await loadNotebooks();
    setMode(st.mode);                     // reload the loaded chapters from storage
    toast(`Imported ${keys.length} chapter(s)`);
  } catch (err) { ask('Import failed: ' + err.message, { alert: true }); }
};
addEventListener('visibilitychange', () => { if (document.hidden) saveAll(); });
addEventListener('pagehide', () => saveAll());

on('marks', renderSwatches);   // color names show as the swatches' tooltips
on('theme', renderSwatches);

// ---- your own pen / highlighter colors (Settings → Pen & highlighter colors). Stored in _marks.palette, so
// they sync. Changing a color here doesn't recolor ink you already drew (ink keeps its own color).
function savePalette(pen, hl) {
  marks.palette = { pen, hl, at: Date.now() };
  saveMarks();                                   // also applies it (setPalette) and redraws the swatches
  renderPalette();
}
function renderPalette() {
  const box = $('#palBox'); if (!box) return;
  const row = (kind, list) => `<div class="palrow"><span class="fine">${kind === 'hl' ? 'Highlighter' : 'Pen'}</span>` +
    list.map((c, i) => `<span class="palsw"><label style="background:${inkColor(c, kind === 'hl')}" title="Tap to change"><input type="color" value="${c}" data-k="${kind}" data-i="${i}" class="vh" aria-label="Color ${i + 1}"></label>${list.length > 1 ? `<button data-k="${kind}" data-i="${i}" title="Remove this color" aria-label="Remove color ${i + 1}">✕</button>` : ''}</span>`).join('') +
    `<label class="paladd" title="Add a color">+<input type="color" value="${kind === 'hl' ? '#ffe15a' : '#1f2a44'}" data-k="${kind}" data-i="new" class="vh" aria-label="Add a color"></label></div>`;
  const custom = !!marks.palette;
  box.innerHTML = row('pen', PEN_COLORS) + row('hl', HL_COLORS) +
    `<p class="fine">Pen and highlighter colors pair up by position (the first pen color goes with the first highlighter color). Changing a color doesn't recolor ink you already drew.${custom ? ' <button id="palReset" class="add">Reset to the standard colors</button>' : ''}</p>`;
  box.querySelectorAll('input[type=color]').forEach(inp => inp.onchange = () => {
    const pen = [...PEN_COLORS], hl = [...HL_COLORS], list = inp.dataset.k === 'hl' ? hl : pen, kind = inp.dataset.k;
    if (inp.dataset.i === 'new') { if (!list.includes(inp.value)) list.push(inp.value); }
    else {
      const old = list[+inp.dataset.i]; list[+inp.dataset.i] = inp.value;
      if (st.color[kind] === old) { st.color[kind] = inp.value; prefs(); }
      if (marks.colors[old] && !marks.colors[inp.value]) { marks.colors[inp.value] = marks.colors[old]; }   // the key's meaning follows the color (old ink keeps it too)
    }
    savePalette(pen, hl);
  });
  box.querySelectorAll('button[data-i]').forEach(b => b.onclick = () => {
    const pen = [...PEN_COLORS], hl = [...HL_COLORS], kind = b.dataset.k, list = kind === 'hl' ? hl : pen;
    const [gone] = list.splice(+b.dataset.i, 1);
    if (st.color[kind] === gone) { st.color[kind] = list[0]; prefs(); }
    savePalette(pen, hl);
  });
  const r = $('#palReset');
  if (r) r.onclick = () => {
    marks.palette = null;
    if (!DEFAULT_PEN.includes(st.color.pen)) st.color.pen = DEFAULT_PEN[0];
    if (!DEFAULT_HL.includes(st.color.hl)) st.color.hl = DEFAULT_HL[0];
    prefs(); saveMarks(); renderPalette();
  };
}
// Color key: one meaning per pen/highlighter pair, stored as the color names (_marks.colors, synced),
// shown on the toolbar swatches, when you pick a color, and in My Stuff's color filter.
function renderKey() {
  const box = $('#keyBox'); if (!box) return;
  if (box.contains(document.activeElement)) return;          // don't redraw under the cursor
  const n = Math.max(PEN_COLORS.length, HL_COLORS.length);
  let h = '';
  for (let i = 0; i < n; i++) {
    const p = PEN_COLORS[i], q = HL_COLORS[i], name = (p && marks.colors[p]) || (q && marks.colors[q]) || '';
    h += `<div class="keyrow">${p ? `<span class="keysw pen" style="background:${inkColor(p)}" title="Pen"></span>` : '<span class="keysw"></span>'}${q ? `<span class="keysw" style="background:${inkColor(q, true)}" title="Highlighter"></span>` : '<span class="keysw"></span>'}
      <input data-ki="${i}" value="${esc(name)}" placeholder="What this color means" maxlength="60"></div>`;
  }
  h += `<div class="keyacts"><label class="fine">Start from a scheme <select id="keyScheme"><option value="">Choose…</option>${SCHEMES.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('')}</select></label></div><p class="fine" id="keyAbout"></p>`;
  box.innerHTML = h + `<label class="set-row keytoast"><span><b>Say the meaning when I pick a color</b><small>A short note at the bottom, e.g. "Questions"</small></span><input id="keyToast" type="checkbox" class="switch"${localStorage.getItem('ib.keyToast') === '0' ? '' : ' checked'}></label>
    <p class="fine">Each name covers the pen and highlighter color in that row. Names sync with your notes, show on the toolbar swatches, and let you filter My Stuff by meaning (tap a color there).</p>`;
  box.querySelectorAll('input[data-ki]').forEach(inp => inp.onchange = () => {
    const i = +inp.dataset.ki, v = inp.value.trim();
    for (const c of [PEN_COLORS[i], HL_COLORS[i]]) if (c) { if (v) marks.colors[c] = v; else delete marks.colors[c]; }
    saveMarks(); renderSwatches();
  });
  $('#keyToast').onchange = e => localStorage.setItem('ib.keyToast', e.target.checked ? '1' : '0');
  $('#keyScheme').onchange = e => { const s = SCHEMES[+e.target.value]; if (e.target.value === '') return; useScheme(s); };
  box.insertAdjacentHTML('beforeend', `<h4 class="keyh">Colors in your notes that aren't in your key</h4><div id="keyOther"><button class="add" id="keyScan">Check my notes</button>
    <p class="fine">Finds ink in other colors (e.g. from an import or a color you removed) so you can change it to one of your key's colors.</p></div>`);
  $('#keyScan').onclick = scanColors;
}

// Color-key schemes, by the standard color slots (0 black/yellow, 1 red, 2 blue, 3 green, 4 pink).
// A slot left out of `k` is taken out of the palette (ink already drawn keeps its color; recolor it below).
// Common ways people mark a Bible, kept general: none is the "right" one.
const SCHEMES = [
  { name: 'Simple study', about: 'One color for everyday notes, plus questions, themes, what to do about it, and context: notes about people, places, customs and history (Study → People & places can fill in the details).',
    k: { 0: 'Notes & comprehension', 1: 'Context: people, places, customs', 2: 'Questions', 3: 'Themes', 4: 'Application' } },
  { name: 'Inductive: Observe, Interpret, Apply', about: 'The inductive method: first see what the text says, then work out what it means, then how to live it. Red marks key and repeated words.',
    k: { 0: 'Observation (what it says)', 1: 'Key & repeated words', 2: 'Interpretation (what it means)', 3: 'Application (how to live it)', 4: 'Cross-references & connections' } },
  { name: 'SOAP journaling', about: 'Scripture, Observation, Application, Prayer: highlight the verse that stands out, then write what you see, what to do, and a prayer.',
    k: { 0: 'Scripture that stands out', 2: 'Observation', 3: 'Application', 4: 'Prayer' } },
  { name: 'Topical: what the text shows', about: 'Mark by subject, the way many color-coded Bibles do. Good for seeing a theme run through a book.',
    k: { 0: 'God: who he is and what he does', 1: 'Sin, judgment & salvation', 2: 'Promises', 3: 'Commands & growth', 4: 'Prayer & worship' } },
  { name: 'Literary: how the text works', about: 'For close reading: the shape of the passage rather than its subject.',
    k: { 0: 'Main point', 1: 'Contrasts & warnings', 2: 'Questions', 3: 'Repeated words & ideas', 4: 'Connections & quotations' } },
];
async function useScheme(s) {
  const slots = [0, 1, 2, 3, 4], gone = slots.filter(i => !(i in s.k));
  const lines = slots.filter(i => i in s.k).map(i => `• ${['Black/white + yellow', 'Red', 'Blue', 'Green', 'Pink'][i]}: ${s.k[i]}`).join('\n');
  const msg = `Use "${s.name}"?\n\n${lines}${gone.length ? `\n• ${gone.map(i => ['Black/white + yellow', 'Red', 'Blue', 'Green', 'Pink'][i]).join(', ')}: taken out of the palette` : ''}\n\n${s.about}\n\nThis replaces the names for these colors. Ink you already drew keeps its color.`;
  if (!(await ask(msg, { ok: 'Use it' }))) { renderKey(); return; }
  for (const i of slots) for (const c of [DEFAULT_PEN[i], DEFAULT_HL[i]]) { if (i in s.k) marks.colors[c] = s.k[i]; else delete marks.colors[c]; }
  // the palette: the standard colors this scheme uses (in order), then any extra colors you added yourself
  const keep = slots.filter(i => i in s.k);
  const pen = [...keep.map(i => DEFAULT_PEN[i]), ...PEN_COLORS.filter(c => !DEFAULT_PEN.includes(c))];
  const hl = [...keep.map(i => DEFAULT_HL[i]), ...HL_COLORS.filter(c => !DEFAULT_HL.includes(c))];
  for (const k of ['pen', 'hl']) if (!(k === 'hl' ? hl : pen).includes(st.color[k])) st.color[k] = (k === 'hl' ? hl : pen)[0];
  prefs();
  savePalette(pen, hl);                          // saves marks too
  renderSwatches(); renderKey();
  toast(`Color key: ${s.name}`);
}

// Every chapter record's ink colors (pen and highlighter strokes, sticky-note drawings, text boxes) that
// aren't in the current palette, with how many marks use each. Recoloring rewrites those records
// (after a restore point), so it syncs like any edit.
const isChapter = k => !k.startsWith('_');
function eachColored(rec, fn) {
  for (const s of rec.strokes || []) fn(s, s.t === 'hl' ? 'hl' : 'pen');
  for (const t of rec.texts || []) fn(t, 'pen');
  for (const n of rec.notes || []) { fn(n, 'hl'); for (const s of n.s || []) fn(s, s.t === 'hl' ? 'hl' : 'pen'); }   // a note's own color is a highlighter color
}
async function scanColors() {
  const out = $('#keyOther'); out.innerHTML = '<p class="fine">Looking through your notes…</p>';
  await saveAll();
  const recs = await allRecords(), found = new Map();
  const inKey = (c, kind) => (kind === 'hl' ? HL_COLORS : PEN_COLORS).some(x => x.toLowerCase() === c);
  for (const [k, rec] of Object.entries(recs)) {
    if (!isChapter(k) || !rec) continue;
    eachColored(rec, (it, kind) => {
      const c = (it.c || '').toLowerCase(); if (!c.startsWith('#') || inKey(c, kind)) return;
      const id = kind + c, f = found.get(id) || { kind, c, n: 0, ch: new Set() };
      f.n++; f.ch.add(k.replace(/^.*\//, '')); found.set(id, f);
    });
  }
  const list = [...found.values()].sort((a, b) => b.n - a.n);
  if (!list.length) { out.innerHTML = '<p class="fine">Every mark in your notes uses a color in your palette.</p><button class="add" id="keyScan">Check again</button>'; $('#keyScan').onclick = scanColors; return; }
  const opts = kind => (kind === 'hl' ? HL_COLORS : PEN_COLORS).map((c, i) => `<option value="${i}">${esc(marks.colors[c] || `Color ${i + 1}`)}</option>`).join('');
  out.innerHTML = list.map((f, j) => `<div class="keyrow okrow"><span class="keysw${f.kind === 'pen' ? ' pen' : ''}" style="background:${inkColor(f.c, f.kind === 'hl')}"></span>
      <span class="okinfo"><b>${esc(marks.colors[f.c] || (f.kind === 'hl' ? 'Highlighter' : 'Pen'))}</b><small>${f.n} mark${f.n === 1 ? '' : 's'} in ${f.ch.size} chapter${f.ch.size === 1 ? '' : 's'}</small></span>
      <select data-j="${j}"><option value="">Change to…</option>${opts(f.kind)}<option value="add">Keep: add it to my palette</option></select></div>`).join('') +
    '<p class="fine">Changing a color saves a restore point first (Settings → Backups), so you can undo it.</p>';
  out.querySelectorAll('select[data-j]').forEach(sel => sel.onchange = async () => {
    const f = list[+sel.dataset.j], v = sel.value; if (!v) return;
    if (v === 'add') { addColor(f.kind, f.c); return scanColors(); }
    const to = (f.kind === 'hl' ? HL_COLORS : PEN_COLORS)[+v], what = f.kind === 'hl' ? 'highlight' : 'pen mark';
    if (!(await ask(`Change ${f.n} ${what}${f.n === 1 ? '' : 's'} to ${marks.colors[to] || 'this color'}? A restore point is saved first.`, { ok: 'Change' }))) { sel.value = ''; return; }
    await recolor(f.kind, f.c, to);
    scanColors();
  });
}
async function recolor(kind, from, to) {
  const { beforeImport } = await import('./olivetree.js');
  await beforeImport('changing a color');
  const recs = await allRecords(), changed = {};
  for (const [k, rec] of Object.entries(recs)) {
    if (!isChapter(k) || !rec) continue;
    let hit = false;
    eachColored(rec, (it, kd) => { if (kd === kind && (it.c || '').toLowerCase() === from) { it.c = to; hit = true; } });
    if (hit) changed[k] = rec;
  }
  await putRecords(changed);
  if (marks.colors[from] && !marks.colors[to]) marks.colors[to] = marks.colors[from];
  delete marks.colors[from]; saveMarks();
  setMode(st.mode);                              // reload the chapters on screen from storage
  toast(`Changed in ${Object.keys(changed).length} chapter${Object.keys(changed).length === 1 ? '' : 's'}`);
}
on('marks', renderKey);
new MutationObserver(() => { if (!$('#menu').hidden) renderKey(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
on('marks', renderPalette);
new MutationObserver(() => { if (!$('#menu').hidden) renderPalette(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });

// ---- Long-press (finger that scrolls) or right-click on the margin or below the text: add a text box or a
// sticky note right there. Phones hide those tools, so this is the quick way to write in the margin.
// (Long-press on the Bible text itself still searches the word: search.js.)
{
  const menu = document.createElement('div'); menu.className = 'popmenu addmenu'; menu.hidden = true;
  menu.innerHTML = '<button data-add="text">T&nbsp; Text here</button><button data-add="note">▤&nbsp; Sticky note here</button>';
  document.body.append(menu);
  let at = null;
  const close = () => { menu.hidden = true; at = null; };
  scroller.addEventListener('contextmenu', e => {
    const finger = e.pointerType === 'touch' && !document.body.classList.contains('fingerink');
    if (!(finger || e.pointerType === 'mouse') || st.readOnly || document.body.classList.contains('viewonly')) return;
    if (e.target.closest('.text, .tb, .sticky, .xadd, .smark, .lsel')) return;
    const page = pageAtPoint(e.clientY); if (!page) return;
    const [x, y] = page.toPage(e);
    at = { page, x, y };
    menu.hidden = false;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.min(innerWidth - w - 8, Math.max(8, e.clientX - w / 2)) + 'px';
    menu.style.top = Math.min(innerHeight - h - 8, e.clientY + 12) + 'px';
  });
  menu.onclick = e => {
    const b = e.target.closest('[data-add]'); if (!b || !at) return;
    const { page, x, y } = at; close();
    if (b.dataset.add === 'text') textTap(page, x, y); else noteTap(page, x, y);
  };
  addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target)) close(); }, true);
  scroller.addEventListener('scroll', () => { if (!menu.hidden) close(); }, { passive: true });
}
