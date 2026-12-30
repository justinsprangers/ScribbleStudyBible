// Sticky notes: a small icon on the page that opens a side panel with typed text and a handwriting area.
// A note: {id, x, y, z, a (verse anchor), t (typed text), s (strokes, in note units), h (drawing height), c (color, none = classic yellow)}.
// The drawing area is NOTE_W units wide and scaled to the panel, so it looks the same on any screen.
import { $, st, ZONE, PAGE_W, r1, r2, offX, zoneAtScreen, zoneAt, zoneOf, emit, on, els, refName, show, ask, esc, penButton, HL_COLORS } from './core.js';
import { strokeD, bbox, makePath, HOLD_MS, pathLength, lineTo, hasScribble, segDist, scribbleMode, tinyHl } from './geometry.js';
import { toTrash } from './trash.js';
import { marks } from './marks.js';
import { pressureOf, penWidth } from './pen.js';

export const ICON = 40;                  // icon size, page units
const NOTE_W = 600, MORE = 400;
const iconEls = new WeakMap();
export const plainNote = n => ({ id: n.id, x: n.x, y: n.y, z: n.z, a: n.a, t: n.t, s: n.s, h: n.h, ...(n.c ? { c: n.c } : {}) });
const isEmpty = n => !n.t.trim() && !n.s.length;

// The icon in the note's color: the outline, fold and lines are darker shades of it.
const shade = (c, k) => { let h = c.slice(1); if (h.length === 3) h = [...h].map(x => x + x).join(''); return '#' + [0, 2, 4].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join(''); };
const iconSvg = c => c ? ICON_SVG.replace('#f7d66b', c).replace('#e5bf48', shade(c, 0.88)).replaceAll('#b8932b', shade(c, 0.6)).replace('#a07f24', shade(c, 0.5)) : ICON_SVG;
const ICON_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 4h32v22L26 36H4Z" fill="#f7d66b" stroke="#b8932b" stroke-width="2" stroke-linejoin="round"/><path d="M36 26H26v10" fill="#e5bf48" stroke="#b8932b" stroke-width="2" stroke-linejoin="round"/><path d="M10 13h20M10 19h20M10 25h11" stroke="#a07f24" stroke-width="2" stroke-linecap="round" class="lines"/></svg>`;

// Note tool: tap the page to put a note there, then it opens.
export function noteTap(page, x, y) {
  const z = zoneAt(page, x, y), lim = st.contain ? ZONE[z] : [0, PAGE_W];
  const nx = Math.min(Math.max(x - offX(z) - ICON / 2, lim[0]), lim[1] - ICON);
  const n = { id: Date.now().toString(36), z, x: r1(nx), y: r1(y - ICON / 2), t: '', s: [], h: 700 };
  n.a = page.anchorAt(n.y + ICON / 2);
  page.notes.push(n);
  addNoteEl(page, n);
  page.changed(); page.fit();
  openNote(page, n);
}

export function addNoteEl(page, n) {
  const el = document.createElement('div');
  el.className = 'sticky';
  el.innerHTML = iconSvg(n.c);
  iconEls.set(n, el);
  page.noteL.append(el);
  placeNote(page, n);
  updateIcon(n);
  // Tap opens it. Dragging moves it: pen or mouse right away, a finger after holding still for a moment (a finger
  // passing over a note is usually scrolling), or right away with the note tool.
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY;
    let moved = false, dx = 0, dy = 0, free = !document.body.classList.contains('viewonly') && (e.pointerType !== 'touch' || st.tool === 'note');
    const hold = free || document.body.classList.contains('viewonly') ? 0 : setTimeout(() => { free = true; el.classList.add('lift'); if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) {} }, 350);
    const mv = ev => {
      if (!free) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10) clearTimeout(hold); return; }
      dx = (ev.clientX - sx) / st.k; dy = (ev.clientY - sy) / st.k;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
      moved = true; el.classList.add('lift');
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const up = ev => {
      clearTimeout(hold); el.classList.remove('lift');
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.style.transform = '';
      if (!moved) return !free && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10 ? undefined : openNote(page, n);
      const at = () => ({ x: n.x, y: n.y, z: n.z, a: n.a }), was = at();
      const sxp = n.x + offX(zoneOf(n)) + dx, top = n.y + page.dyOf(n) + dy;
      const zb = zoneAt(page, sxp + ICON / 2, top + ICON / 2), z = zb === 'x' || n.z === 'x' || !st.contain ? zb : n.z, lim = st.contain ? ZONE[z] : [0, PAGE_W];
      n.z = z; n.x = r1(Math.min(Math.max(sxp - offX(z), lim[0]), lim[1] - ICON));
      n.y = r1(Math.min(Math.max(0, top), page.h - ICON - 4)); n.a = page.anchorAt(n.y + ICON / 2);   // re-anchor where it was dropped
      const now = at(), put = p => { Object.assign(n, p); placeNote(page, n); titleOf(page, n); page.changed(); page.fit(); };
      put(now);
      emit('undoPush', { page, run: { undo: () => put(was), redo: () => put(now) } });
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  return el;
}
export const noteEl = n => iconEls.get(n);
export function placeNote(page, n) {
  const el = iconEls.get(n); if (!el) return;
  el.style.left = (n.x + offX(zoneOf(n))) + 'px';
  el.style.top = (n.y + page.dyOf(n)) + 'px';
}
function updateIcon(n) {
  const el = iconEls.get(n); if (!el) return;
  const first = n.t.trim().split('\n')[0];
  el.title = first ? `Note: ${first}` : n.s.length ? 'Note (handwritten)' : 'Empty note';
  el.classList.toggle('empty', isEmpty(n));
}
export function removeNote(page, n) {
  const i = page.notes.indexOf(n); if (i >= 0) page.notes.splice(i, 1);
  const el = iconEls.get(n); if (el) el.remove();
  page.changed(); page.fit();
}

// ---- color: any of your highlighter colors, with the meaning you gave it (color key)
function colorRow(page, n) {
  const row = body.querySelector('.ncolors'); if (!row) return;
  body.style.setProperty('--note', n.c || ''); body.classList.toggle('tinted', !!n.c);
  const list = n.c && !HL_COLORS.includes(n.c) ? [...HL_COLORS, n.c] : HL_COLORS;   // keep showing a color that has left the palette
  row.innerHTML = list.map(c => `<button class="ncol${c === n.c ? ' on' : ''}" data-c="${c}" style="background:${c}" title="${esc(marks.colors[c] || 'Color')}" aria-label="${esc(marks.colors[c] || 'Color')}" aria-pressed="${c === n.c}"></button>`).join('') + `<span class="fine">${esc((n.c && marks.colors[n.c]) || '')}</span>`;
  row.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
    if (b.dataset.c === n.c) delete n.c; else n.c = b.dataset.c;      // tap the picked one again: back to plain
    const el = iconEls.get(n); if (el) el.innerHTML = iconSvg(n.c);
    page.changed(); colorRow(page, n);
  });
}
on('marks', () => { if (open && !open.opt.head) colorRow(open.page, open.n); });
function titleOf(page, n) { if (open && open.n === n) $('#noteTitle').textContent = `Note · ${refName(page.b, page.c)}${n.a ? ':' + n.a.v : ''}`; }

// ---- the note panel
let open = null;                         // { page, n, target, svg }
const panel = $('#note'), body = $('#noteBody');

// An open note never covers the page: beside it when the screen is wide enough for both, otherwise along the
// bottom with the page above (same idea as the Study panel). The note's icon is kept in view.
// Right side or bottom follows the same choice as the Study panel (Settings "Side panels", ib.stDock; ◨/⬓ swaps it).
function dockNote() {
  const pref = localStorage.getItem('ib.stDock') || 'auto';
  const on = !panel.hidden && !panel.classList.contains('tabfull'), cl = document.body.classList,
    side = on && (pref === 'right' ? innerWidth >= 600 : pref === 'auto' && innerWidth >= (cl.contains('docked') ? 1000 : 1100));   // with Study open, on the same side as it
  $('#noteDock').innerHTML = side ? '⬓<span>Bottom</span>' : '◨<span>Side</span>';
  $('#noteDock').title = side ? 'Move the panel to the bottom' : 'Move the panel to the right side';
  const was = [cl.contains('notedock'), cl.contains('notedock-bottom'), document.body.style.getPropertyValue('--noteW')];
  cl.toggle('notedock', side); cl.toggle('notedock-bottom', on && !side);
  if (side) document.body.style.setProperty('--noteW', panel.offsetWidth + 'px');
  if (was[0] === side && was[1] === (on && !side) && was[2] === document.body.style.getPropertyValue('--noteW')) return;
  emit('resized');
  const ic = open && iconEls.get(open.n);
  if (ic) requestAnimationFrame(() => {
    const sc = document.querySelector('#scroll'), r = ic.getBoundingClientRect(), s = sc.getBoundingClientRect();
    if (r.top < s.top + 10 || r.bottom > s.bottom - 10) sc.scrollTop += r.top - s.top - s.height * 0.3;
    if (r.left < s.left + 10 || r.right > s.right - 10) sc.scrollLeft += r.left - s.left - s.width * 0.3;   // page keeps its size: slide it
  });
}
new MutationObserver(dockNote).observe(panel, { attributes: true, attributeFilter: ['hidden', 'class'] });
addEventListener('resize', dockNote);
on('studyDock', dockNote);                 // Study opened, closed or moved: share the space with it (style.css "Study + note")
on('studyOpen', () => { if (document.body.classList.contains('simple') && !panel.classList.contains('tabfull')) closeNote(); });   // phone: one panel at a time
$('#noteDock').onclick = () => {
  const v = document.body.classList.contains('notedock') ? 'bottom' : 'right';
  localStorage.setItem('ib.stDock', v); const sel = $('#stDockSel'); if (sel) sel.value = v;
  dispatchEvent(new Event('resize'));      // the note and Study panels both re-dock
};

// opt (sermon pages, sermons.js): {title, head(el) fills a header above the text, onClose(), onDelete()}.
// `page` is then a stand-in with changed() that saves the sermon. In a tab of its own (tabs.js): {tab: {close(), side()}}
// fills the screen; toTab() is what the header's Tab button does otherwise.
export function openNote(page, n, opt = {}) {
  closeNote();
  $('#noteTitle').textContent = opt.title || `Note · ${refName(page.b, page.c)}${n.a ? ':' + n.a.v : ''}`;
  panel.classList.toggle('tabfull', !!opt.tab); $('#noteDock').hidden = !!opt.tab;
  $('#noteTab').hidden = !opt.tab && !opt.toTab;
  $('#noteTab').innerHTML = opt.tab ? '◨<span>To side</span>' : '⧉<span>To tab</span>';
  $('#noteTab').title = opt.tab ? 'Show this beside the Bible instead of in its own tab' : 'Open in its own full-screen tab, to flip between it and the Bible';
  panel.classList.toggle('sermon', !!opt.head); $('#noteDel').hidden = false;
  body.innerHTML = `${opt.head ? '<div class="shead"></div>' : '<div class="ncolors" role="group" aria-label="Note color"></div>'}<textarea class="ntext" placeholder="Type here…" spellcheck="true"></textarea>
    <div class="nink"><svg class="nsvg" width="${NOTE_W}" height="${n.h}" viewBox="0 0 ${NOTE_W} ${n.h}"><g class="nhl"></g><g class="npen"></g></svg></div>
    <button class="nmore">More space ↓</button>`;
  const ta = body.querySelector('.ntext'), svg = body.querySelector('.nsvg');
  // The undo target for this note's drawing (same shape as a page: strokes, addStrokeEl, changed).
  const target = {
    page, strokes: n.s,
    addStrokeEl(s, live) {
      const el = makePath(s, live), now = open && open.n === n ? open.svg : svg;   // undo after closing and reopening draws in the new panel
      now.querySelector(s.t === 'hl' ? '.nhl' : '.npen').append(el); els.set(s, el); return el;
    },
    changed() { page.changed(); updateIcon(n); },
  };
  open = { page, n, target, svg, opt };
  body.classList.remove('tinted');
  if (opt.head) opt.head(body.querySelector('.shead')); else colorRow(page, n);
  for (const s of n.s) target.addStrokeEl(s);
  ta.value = n.t;
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.max(70, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', () => { n.t = ta.value; grow(); target.changed(); });
  body.querySelector('.nmore').onclick = () => setHeight(n.h + MORE);
  show('note');
  requestAnimationFrame(grow);
  if (!n.t && !n.s.length) ta.focus();
  emit('noteOpen', page, n);
}
function setHeight(h) {
  const { n, svg, page } = open;
  n.h = h; svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${NOTE_W} ${h}`);
  page.changed();
}
export function closeNote() {
  if (!open) return;
  const { page, n, opt } = open;
  open = null;
  show('note', false);
  body.replaceChildren();
  if (opt && opt.onClose) opt.onClose();
  else if (n && isEmpty(n)) removeNote(page, n);
  emit('noteClosed');
}
// The open note was changed from outside (a sync): draw it again in place.
export function refreshNote(n) {
  if (!open || open.n !== n) return;
  const { page, opt } = open, hidden = panel.hidden, y = body.scrollTop;
  open = null; openNote(page, n, opt);
  if (hidden) show('note', false); else body.scrollTop = y;
}
// A sermon tab out of view: the panel only hides, so its place, drawing and undo are still there on return.
export function parkNote() { if (open) { clearTimeout(holdT); cur = null; swipe = null; show('note', false); } }
export function unparkNote(n) { if (!open || open.n !== n || !panel.hidden || !open.opt.tab) return false; show('note'); return true; }
export const openNoteId = () => open && open.n.id;
$('#noteClose').onclick = () => open && open.opt.tab ? open.opt.tab.close() : closeNote();
$('#noteTab').onclick = () => { if (open) open.opt.tab ? open.opt.tab.side() : open.opt.toTab(); };
$('#noteDel').onclick = async () => {
  if (!open || open.readOnly) return;
  const { page, n, opt } = open;
  if (!isEmpty(n) && !(await ask(`Delete this ${opt.onDelete ? 'sermon' : 'note'}? You can restore it from My Stuff → Trash for 30 days.`, { ok: 'Delete' }))) return;
  if (!open || open.n !== n) return;
  open = null; show('note', false); body.replaceChildren();
  if (opt.onDelete) return opt.onDelete();
  if (!isEmpty(n)) {
    const first = (n.t || '').trim().split('\n')[0].slice(0, 40);
    await toTrash('note', `Sticky note · ${refName(page.b, page.c)}${n.a ? ':' + n.a.v : ''}${first ? ' · ' + first : n.s.length ? ' (handwritten)' : ''}`, {}, { key: page.key, note: plainNote(n) });
  }
  removeNote(page, n);
};
// Closing a chapter (scrolled away) closes its note.
on('unload', p => { if (open && open.page === p) closeNote(); });

// ---- drawing in the note (same pen, highlighter and eraser as the page)
let cur = null, rq = 0, swipe = null, holdT = 0;
function straighten() {
  if (!cur || cur.erase || cur.straight || pathLength(cur.p) < 30) return;
  const p = cur.p, k = p.length;
  cur.straight = true;
  cur.p = lineTo(p, p[k - 3], p[k - 2], cur.t === 'hl' ? 0.21 : 0.12);
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
  draw();
}
const toNote = e => { const r = open.svg.getBoundingClientRect(), f = NOTE_W / r.width; return [(e.clientX - r.left) * f, (e.clientY - r.top) * f]; };

body.addEventListener('pointerdown', e => {
  if (!open || !e.target.closest('.nsvg')) return;
  if (e.pointerType === 'touch' && !document.body.classList.contains('fingerink')) {   // finger scrolls the panel
    swipe = { id: e.pointerId, y: e.clientY }; body.setPointerCapture(e.pointerId); return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  body.setPointerCapture(e.pointerId);
  const [x, y] = toNote(e);
  if (st.tool === 'erase' || penButton(e)) { cur = { erase: true, removed: [], last: null }; eraseAt(x, y); return; }
  const t = st.tool === 'hl' ? 'hl' : 'pen';
  cur = { t, c: st.color[t], w: t === 'hl' ? st.hlWidth : penWidth(), p: [r1(x), r1(y), r2(pressureOf(e))], ...(t === 'hl' ? { f: 2 } : {}) };
  open.target.addStrokeEl(cur, true);
  draw();
});
body.addEventListener('pointermove', e => {
  if (swipe && swipe.id === e.pointerId) { body.scrollTop -= e.clientY - swipe.y; swipe.y = e.clientY; return; }
  if (!cur || !open) return;
  const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
  if (cur.erase) { for (const ev of evs.length ? evs : [e]) eraseAt(...toNote(ev)); return; }
  if ((cur.t === 'hl' && st.hlStraight) || cur.straight) {
    const [x, y] = toNote(e);
    cur.p = lineTo(cur.p, x, y, cur.t === 'hl' ? 0.21 : 0.12);
  } else {
    let moved = false;
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = toNote(ev), p = cur.p, k = p.length;
      if (Math.hypot(x - p[k - 3], y - p[k - 2]) < 0.8) continue;
      p.push(r1(x), r1(y), r2(pressureOf(ev)));
      moved = true;
    }
    if (moved) { clearTimeout(holdT); holdT = setTimeout(straighten, HOLD_MS); }   // hold still -> straight line
  }
  if (!rq) rq = requestAnimationFrame(draw);
});
function draw() { rq = 0; if (cur && !cur.erase) els.get(cur).setAttribute('d', strokeD(cur)); }
function end(e) {
  if (swipe && swipe.id === e.pointerId) { swipe = null; return; }
  clearTimeout(holdT);
  if (!cur || !open) { cur = null; return; }
  cancelAnimationFrame(rq); rq = 0;
  const { target, n } = open;
  if (cur.erase) {
    if (cur.removed.length) { emit('undoPush', { del: cur.removed }); target.changed(); }
  } else {
    if (tinyHl(cur)) { els.get(cur).remove(); cur = null; return; }   // a tap or slip
    draw();
    if (cur.t === 'pen' && !cur.straight && scribbleMode() !== 'off' && scribbleOut(cur, n, target)) { cur = null; return; }
    delete cur.straight;
    cur.bb = bbox(cur.p);
    n.s.push(cur);
    emit('undoPush', { page: target, add: cur });
    target.changed();
    if (cur.bb[3] > n.h - 120) setHeight(n.h + MORE);      // keep room to write below
  }
  cur = null;
}
body.addEventListener('pointerup', end);
body.addEventListener('pointercancel', end);
// Sweeps from the last point (fast swipes don't skip ink) and tests stroke segments, not just points.
function eraseAt(x, y) {
  const last = cur.last || [x, y]; cur.last = [x, y];
  const k = Math.max(1, Math.ceil(Math.hypot(x - last[0], y - last[1]) / 4));
  for (let i = 1; i <= k; i++) eraseHit(last[0] + (x - last[0]) * i / k, last[1] + (y - last[1]) * i / k);
}
const hits = (s, x, y, r) => s.p.length < 6 ? Math.hypot(s.p[0] - x, s.p[1] - y) < r :
  s.p.some((_, j) => j % 3 === 0 && j + 5 < s.p.length && segDist(x, y, s.p[j], s.p[j + 1], s.p[j + 3], s.p[j + 4]) < r);
function eraseHit(x, y) {
  const { n, target } = open, R = 10;
  for (let i = n.s.length - 1; i >= 0; i--) {
    const s = n.s[i], b = s.bb, r = R + s.w / 2;
    if (x < b[0] - r || x > b[2] + r || y < b[1] - r || y > b[3] + r) continue;
    if (hits(s, x, y, r)) { cur.removed.push({ page: target, s }); n.s.splice(i, 1); els.get(s).remove(); }
  }
}
// Scribble out inside the note: a stroke with a scribble in it deletes the ink its whole path touches.
function scribbleOut(s, n, target) {
  if (!hasScribble(s.p, scribbleMode())) return false;
  const removed = [], sb = bbox(s.p), q = [];
  for (let k = 0; k + 3 < s.p.length; k += 3) {
    const [ax, ay, bx, by] = [s.p[k], s.p[k + 1], s.p[k + 3], s.p[k + 4]], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
    for (let i = 0; i < m; i++) q.push(ax + (bx - ax) * i / m, ay + (by - ay) * i / m);
  }
  for (let i = n.s.length - 1; i >= 0; i--) {
    const o = n.s[i], b = o.bb, r = 4 + o.w / 2;
    if (sb[2] < b[0] - r || sb[0] > b[2] + r || sb[3] < b[1] - r || sb[1] > b[3] + r) continue;
    let hit = false;
    for (let k = 0; !hit && k < q.length; k += 2) hit = hits(o, q[k], q[k + 1], r);
    if (hit) { removed.push({ page: target, s: o }); n.s.splice(i, 1); els.get(o).remove(); }
  }
  if (!removed.length) return false;
  els.get(s).remove();
  emit('undoPush', { del: removed }); target.changed();
  return true;
}
