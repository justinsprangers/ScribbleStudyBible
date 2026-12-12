// Toolbar, menu, book picker, keyboard shortcuts, backup export/import.
import { $, B, NT_START, st, prefs, ask, on, emit, inkColor, PEN_COLORS, HL_COLORS, WIDTHS, HL_WIDTHS, SPLIT, show, toast, thumb, refName, esc } from './core.js';
import { styleText, editActive } from './textboxes.js';
import { allRecords, putRecords } from './store.js';
import { open, step, setZoom, setLock, setMode, pages, saveAll, back } from './viewer.js';
import { loadMarks, marks } from './marks.js';
import { loadNotebooks } from './notebooks.js';
import { closeNote } from './notes.js';
import { undo, redo } from './ink.js';
import { hasSelection, deleteSelection, clear as clearLasso } from './lasso.js';

// ---- tools
export function setTool(t) {
  st.tool = t;
  document.body.dataset.tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  if (t !== 'text' && document.activeElement && document.activeElement.closest && document.activeElement.closest('.tb')) document.activeElement.blur();
  renderSwatches();
  emit('tool', t);
}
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
    b.onclick = () => { st.color[kind] = c; prefs(); renderSwatches(); editActive(t => t.c = c); };
    box.append(b);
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
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#zoomIn').onclick = () => setZoom(st.zoom * 1.25);
$('#zoomOut').onclick = () => setZoom(st.zoom / 1.25);
$('#zoomPct').onclick = () => setZoom(1);
// Hide / show the notes margin: the text column fills the screen; margin ink stays saved, just out of view.
function marginUI() {
  const b = $('#marginBtn');
  b.classList.toggle('on', st.noMargin); b.setAttribute('aria-pressed', st.noMargin);
  b.title = st.noMargin ? 'Show the notes margin' : 'Hide the notes margin (more room for the Bible text)';
}
$('#marginBtn').onclick = () => {
  const sc = $('#scroll'), y = sc.scrollTop / st.k;
  st.noMargin = !st.noMargin; prefs(); marginUI();
  emit('resized');
  sc.scrollTop = y * st.k; sc.scrollLeft = 0;
};
marginUI();
$('#fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});

// ---- menu settings
export function applySide() {
  document.body.classList.toggle('side-right', st.side === 'right');
  for (const p of pages) { p.placeAll(); for (const t of p.texts) styleText(p, t); }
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
$('#scrollMode').checked = st.mode === 'scroll';
$('#scrollMode').onchange = () => setMode($('#scrollMode').checked ? 'scroll' : 'page');
$('#fingerDraw').checked = localStorage.getItem('ib.finger') === '1';
$('#fingerDraw').onchange = () => localStorage.setItem('ib.finger', $('#fingerDraw').checked ? '1' : '0');
// Thumb eraser. Toggle mode (default): each press switches the eraser on or off. Hold mode: the pen erases
// while a finger holds the button. Touch is read from touch events (they keep coming with a palm on the
// page, where pointer events can be cancelled), and it reacts on the press, not the release. The pen can
// tap it too (Galaxy tablets ignore fingers while the S Pen is near the screen).
{
  const btn = $('#thumbErase'), sel = $('#thumbSide'), modeSel = $('#thumbMode');
  const def = matchMedia('(pointer: coarse)').matches ? 'left' : 'off';
  const place = () => { const v = localStorage.getItem('ib.thumb') || def; sel.value = v; btn.hidden = v === 'off'; btn.classList.toggle('right', v === 'right'); };
  sel.onchange = () => { localStorage.setItem('ib.thumb', sel.value); place(); };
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
$('#scribbleErase').checked = localStorage.getItem('ib.scribble') !== '0';
$('#scribbleErase').onchange = () => localStorage.setItem('ib.scribble', $('#scribbleErase').checked ? '1' : '0');

// ---- keys
addEventListener('keydown', e => {
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); return back(); }
  if (e.key === 'Escape') { clearLasso(); document.querySelectorAll('.modal').forEach(m => m.hidden = true); if (document.activeElement) document.activeElement.blur(); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); return setZoom(st.zoom * 1.25); }
  if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); return setZoom(st.zoom / 1.25); }
  if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); return setZoom(1); }
  if (e.target.matches('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (e.ctrlKey || e.metaKey || e.altKey) return;
  else if (e.key === 'p') setTool('pen');
  else if (e.key === 'h') setTool('hl');
  else if (e.key === 'e') setTool('erase');
  else if (e.key === 't') setTool('text');
  else if (e.key === 'n') setTool('note');
  else if (e.key === 'l') setTool('lasso');
  else if ((e.key === 'Delete' || e.key === 'Backspace') && hasSelection()) deleteSelection();
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
});

// ---- modals & drawers
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => {
  show(b.dataset.close, false);
});
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.hidden = true; }));
$('#menuBtn').onclick = () => show('menu');
$('#helpBtn').onclick = () => { show('menu', false); show('help'); };

// ---- book / chapter picker
$('#nav').onclick = () => { pickBooks(); show('picker'); };
function pickBooks() {
  $('#pickTitle').textContent = 'Books';
  const btn = (b, i) => `<button data-b="${i}" class="${i >= NT_START ? 'nt' : ''}">${b.name}</button>`;
  $('#pickBody').innerHTML =
    `<h4>Old Testament</h4><div class="grid">${B.slice(0, NT_START).map(btn).join('')}</div>` +
    `<h4>New Testament</h4><div class="grid">${B.slice(NT_START).map((b, i) => btn(b, i + NT_START)).join('')}</div>`;
  $('#pickBody').querySelectorAll('[data-b]').forEach(el => el.onclick = () => pickChapter(+el.dataset.b));
}
function pickChapter(b) {
  if (B[b].ch.length === 1) return pickVerse(b, 0, false);
  $('#pickTitle').textContent = B[b].name;
  $('#pickBody').innerHTML = `<button class="pback">‹ Books</button><div class="grid nums">${B[b].ch.map((_, i) => `<button data-c="${i}">${i + 1}</button>`).join('')}</div>`;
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
    <h4>Or pick a verse</h4><div class="grid nums">${list.map(v => `<button data-v="${v}">${v}</button>`).join('')}</div>`;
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
