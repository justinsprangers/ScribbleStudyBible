// Sticky notes: a small icon on the page that opens a side panel with typed text and a handwriting area.
// A note: {id, x, y, z, a (verse anchor), t (typed text), s (strokes, in note units), h (drawing height)}.
// The drawing area is NOTE_W units wide and scaled to the panel, so it looks the same on any screen.
import { $, st, ZONE, PAGE_W, r1, r2, offX, zoneAtScreen, zoneOf, emit, on, els, refName, show, ask } from './core.js';
import { strokeD, bbox, makePath, HOLD_MS, pathLength, lineTo } from './geometry.js';

export const ICON = 40;                  // icon size, page units
const NOTE_W = 600, MORE = 400;
const iconEls = new WeakMap();
export const plainNote = n => ({ id: n.id, x: n.x, y: n.y, z: n.z, a: n.a, t: n.t, s: n.s, h: n.h });
const isEmpty = n => !n.t.trim() && !n.s.length;

const ICON_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 4h32v22L26 36H4Z" fill="#f7d66b" stroke="#b8932b" stroke-width="2" stroke-linejoin="round"/><path d="M36 26H26v10" fill="#e5bf48" stroke="#b8932b" stroke-width="2" stroke-linejoin="round"/><path d="M10 13h20M10 19h20M10 25h11" stroke="#a07f24" stroke-width="2" stroke-linecap="round" class="lines"/></svg>`;

// Note tool: tap the page to put a note there, then it opens.
export function noteTap(page, x, y) {
  const z = zoneAtScreen(x), lim = st.contain ? ZONE[z] : [0, PAGE_W];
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
  el.innerHTML = ICON_SVG;
  iconEls.set(n, el);
  page.noteL.append(el);
  placeNote(page, n);
  updateIcon(n);
  // Tap opens it. With the note tool, dragging moves it.
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY;
    let moved = false, dx = 0, dy = 0;
    const mv = ev => {
      if (st.tool !== 'note') return;
      dx = (ev.clientX - sx) / st.k; dy = (ev.clientY - sy) / st.k;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moved = true;
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const up = () => {
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.style.transform = '';
      if (!moved) return openNote(page, n);
      const sxp = n.x + offX(zoneOf(n)) + dx, top = n.y + page.dyOf(n) + dy;
      const z = st.contain ? n.z : zoneAtScreen(sxp + ICON / 2), lim = st.contain ? ZONE[z] : [0, PAGE_W];
      n.z = z; n.x = r1(Math.min(Math.max(sxp - offX(z), lim[0]), lim[1] - ICON));
      n.y = r1(Math.max(0, top)); n.a = page.anchorAt(n.y + ICON / 2);   // re-anchor where it was dropped
      placeNote(page, n); page.changed(); page.fit();
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  return el;
}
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
function removeNote(page, n) {
  const i = page.notes.indexOf(n); if (i >= 0) page.notes.splice(i, 1);
  const el = iconEls.get(n); if (el) el.remove();
  page.changed(); page.fit();
}

// ---- the note panel
let open = null;                         // { page, n, target, svg }
const panel = $('#note'), body = $('#noteBody');

// opt (sermon pages, sermons.js): {title, head(el) fills a header above the text, onClose(), onDelete()}.
// `page` is then a stand-in with changed() that saves the sermon.
export function openNote(page, n, opt = {}) {
  closeNote();
  $('#noteTitle').textContent = opt.title || `Note · ${refName(page.b, page.c)}${n.a ? ':' + n.a.v : ''}`;
  panel.classList.toggle('sermon', !!opt.head); $('#noteDel').hidden = false;
  body.innerHTML = `${opt.head ? '<div class="shead"></div>' : ''}<textarea class="ntext" placeholder="Type here…" spellcheck="true"></textarea>
    <div class="nink"><svg class="nsvg" width="${NOTE_W}" height="${n.h}" viewBox="0 0 ${NOTE_W} ${n.h}"><g class="nhl"></g><g class="npen"></g></svg></div>
    <button class="nmore">More space ↓</button>`;
  const ta = body.querySelector('.ntext'), svg = body.querySelector('.nsvg');
  const gHl = svg.querySelector('.nhl'), gPen = svg.querySelector('.npen');
  // The undo target for this note's drawing (same shape as a page: strokes, addStrokeEl, changed).
  const target = {
    page, strokes: n.s,
    addStrokeEl(s, live) { const el = makePath(s, live); (s.t === 'hl' ? gHl : gPen).append(el); els.set(s, el); return el; },
    changed() { page.changed(); updateIcon(n); },
  };
  open = { page, n, target, svg, opt };
  if (opt.head) opt.head(body.querySelector('.shead'));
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
}
// A read-only page in the same panel (BibleNotes sermons).
export function showPanel(title, html) {
  closeNote();
  $('#noteTitle').textContent = title;
  panel.classList.add('sermon'); $('#noteDel').hidden = true;
  body.innerHTML = html;
  open = { readOnly: true };
  show('note');
  return body;
}
export const openNoteId = () => open && open.n.id;
$('#noteClose').onclick = closeNote;
$('#noteDel').onclick = async () => {
  if (!open || open.readOnly) return;
  const { page, n, opt } = open;
  if (!isEmpty(n) && !(await ask(opt.onDelete ? 'Delete this sermon and everything in it?' : 'Delete this note and everything in it?', { ok: 'Delete' }))) return;
  if (!open || open.n !== n) return;
  open = null; show('note', false); body.replaceChildren();
  if (opt.onDelete) return opt.onDelete();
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
const pressureOf = e => e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5;

body.addEventListener('pointerdown', e => {
  if (!open || !e.target.closest('.nsvg')) return;
  if (e.pointerType === 'touch' && !$('#fingerDraw').checked) {   // finger scrolls the panel
    swipe = { id: e.pointerId, y: e.clientY }; body.setPointerCapture(e.pointerId); return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  e.preventDefault();
  body.setPointerCapture(e.pointerId);
  const [x, y] = toNote(e);
  if (st.tool === 'erase' || (e.pointerType === 'pen' && (e.buttons & 34))) { cur = { erase: true, removed: [] }; eraseAt(x, y); return; }
  const t = st.tool === 'hl' ? 'hl' : 'pen';
  cur = { t, c: st.color[t], w: t === 'hl' ? st.hlWidth : st.width, p: [r1(x), r1(y), r2(pressureOf(e))] };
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
    draw();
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
function eraseAt(x, y) {
  const { n, target } = open, R = 10;
  for (let i = n.s.length - 1; i >= 0; i--) {
    const s = n.s[i], b = s.bb, r = R + s.w / 2;
    if (x < b[0] - r || x > b[2] + r || y < b[1] - r || y > b[3] + r) continue;
    for (let j = 0; j < s.p.length; j += 3) {
      if (Math.hypot(s.p[j] - x, s.p[j + 1] - y) < r) { cur.removed.push({ page: target, s }); n.s.splice(i, 1); els.get(s).remove(); break; }
    }
  }
}
