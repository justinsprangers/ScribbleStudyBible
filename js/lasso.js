// Lasso (L): circle ink on a page to select it, then drag the box to move it, drag the round corner
// handle to resize it, or use the little menu to recolor, copy or delete it. Works on one page at a time;
// every change is one undo step. Text boxes, sticky notes and pictures inside the loop are outlined: they can go
// to another notebook with the ink (transfer.js), but move, resize, copy and delete are for ink only.
import { st, PAGE_W, PEN_COLORS, HL_COLORS, r1, offX, zoneOf, zoneAtScreen, els, emit, on, inkColor, SVGNS } from './core.js';
import { bbox, strokeD, edgeOf, around } from './geometry.js';
import { noteEl, ICON } from './notes.js';

let draw = null;   // the loop being drawn: { page, pts: [x, y, ...], el, last: recent screen points, out: where it left the screen }
let sel = null;    // the selection: { page, items: [strokes], box: [x1, y1, x2, y2], el }

// A stroke's points in page coordinates (stored points are column-relative and anchored to a verse).
function absPts(page, s) {
  const dx = offX(zoneOf(s)), dy = page.dyOf(s), out = [];
  for (let i = 0; i < s.p.length; i += 3) out.push(s.p[i] + dx, s.p[i + 1] + dy);
  return out;
}
function absBox(page, s) {
  const dx = offX(zoneOf(s)), dy = page.dyOf(s), r = s.w / 2;
  return [s.bb[0] + dx - r, s.bb[1] + dy - r, s.bb[2] + dx + r, s.bb[3] + dy + r];
}
function inside(poly, x, y) {
  let a = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) a = !a;
  }
  return a;
}
const snap = s => ({ p: s.p.slice(), c: s.c, w: s.w, z: s.z, a: s.a && { ...s.a }, bb: s.bb.slice() });

// ---- drawing the loop (called from ink.js)
export function lassoDown(page, x, y) {
  clear();
  const el = document.createElementNS(SVGNS, 'path');
  el.setAttribute('class', 'lassoP');
  page.penL.append(el);
  draw = { page, pts: [x, y], el, last: [] };
}
export function lassoMove(e) {
  if (!draw) return;
  draw.last.push([e.clientX, e.clientY, e.timeStamp]); if (draw.last.length > 5) draw.last.shift();
  const [x, y] = draw.page.toPage(e), p = draw.pts;
  if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 3) return;
  p.push(r1(x), r1(y));
  draw.el.setAttribute('d', 'M' + p.join(' ') + 'Z');
}
// Off the edge of the screen the tablet reports the pen as lifted. A loop that ends at an edge (or was heading
// over it) therefore waits a moment: when the pen comes back it carries on, otherwise it closes as drawn.
const WAIT = 1500;   // ms
function leaving(e) {
  if (!e || e.pointerType === 'mouse') return null;         // a mouse keeps reporting outside the window
  const l = draw.last, z = l[l.length - 1]; if (!z) return null;
  const [x, y, t] = z, a = l[0], dt = Math.max(1, t - a[2]), ahead = 50 / dt;   // where it would be 50 ms later
  const side = edgeOf(x, y, innerWidth, innerHeight) || edgeOf(x + (x - a[0]) * ahead, y + (y - a[1]) * ahead, innerWidth, innerHeight, 0);
  return side ? { side, x, y } : null;
}
export function lassoResume(e) {
  if (!draw || !draw.out) return false;
  const w = innerWidth, h = innerHeight, side = edgeOf(e.clientX, e.clientY, w, h, 160);
  // On the bar or a panel only when it comes back where it left; otherwise that's a tap on a button.
  if (!e.target.closest('#scroll') && side !== draw.out.side) { finish(); return false; }
  clearTimeout(draw.timer);
  for (const [x, y] of around(draw.out, { side, x: e.clientX, y: e.clientY }, w, h)) draw.pts.push(...draw.page.toPage({ clientX: x, clientY: y }).map(r1));
  draw.out = null; draw.last = []; draw.el.classList.remove('waiting');
  lassoMove(e);
  return true;
}
export function lassoEnd(e) {
  if (!draw) return;
  const out = leaving(e);
  if (out) { draw.out = out; draw.el.classList.add('waiting'); draw.timer = setTimeout(finish, WAIT); return; }
  finish();
}
function finish() {
  if (!draw) return;
  const { page, pts, el, timer } = draw;
  clearTimeout(timer); draw = null; el.remove();
  if (pts.length < 8) return;
  // A stroke is picked when at least half of it is inside the loop.
  const items = page.strokes.filter(s => {
    const a = absPts(page, s), step = Math.max(2, Math.floor(a.length / 2 / 30) * 2);
    let n = 0, k = 0;
    for (let i = 0; i < a.length; i += step) { n++; if (inside(pts, a[i], a[i + 1])) k++; }
    return n && k / n >= 0.5;
  });
  const mid = (o, w, h) => inside(pts, o.x + offX(zoneOf(o)) + w / 2, o.y + page.dyOf(o) + h / 2);
  const more = {
    texts: page.texts.filter(t => { const b = textEl(page, t); return b && t.t.trim() && mid(t, t.w, b.offsetHeight); }),
    notes: page.notes.filter(n => mid(n, ICON, ICON)),
    imgs: page.imgs.filter(i => mid(i, i.w, i.h)),
  };
  if (items.length || more.texts.length || more.notes.length || more.imgs.length) select(page, items, more);
}
const textEl = (page, t) => [...page.boxL.children].find(b => b._t === t);
const moreEls = (page, m) => [...m.texts.map(t => textEl(page, t)), ...m.notes.map(noteEl), ...m.imgs.map(i => page.imgL.querySelector(`[data-id="${i.id}"]`))].filter(Boolean);

// ---- the selection box
function select(page, items, more = { texts: [], notes: [], imgs: [] }) {
  clear();
  const el = document.createElement('div');
  el.className = 'lsel';
  el.innerHTML = '<div class="lbox"></div><div class="lgrip" title="Drag to resize"></div><div class="lmenu"></div>';
  page.el.append(el);
  sel = { page, items, el, more, marked: moreEls(page, more) };
  for (const m of sel.marked) m.classList.add('lpick');
  menu();
  place();
  if (!items.length) { el.classList.add('noink'); return; }   // nothing to drag
  dragger(el.querySelector('.lbox'), 'move');
  dragger(el.querySelector('.lgrip'), 'size');
}
function place() {
  const { page, items, el } = sel;
  const bs = items.length ? items.map(s => absBox(page, s)) : sel.marked.map(m => [m.offsetLeft, m.offsetTop, m.offsetLeft + m.offsetWidth, m.offsetTop + m.offsetHeight]);
  const b = sel.box = [Math.min(...bs.map(x => x[0])), Math.min(...bs.map(x => x[1])), Math.max(...bs.map(x => x[2])), Math.max(...bs.map(x => x[3]))];
  const pad = 6, k = st.k, box = el.querySelector('.lbox'), grip = el.querySelector('.lgrip'), m = el.querySelector('.lmenu');
  Object.assign(box.style, { left: b[0] - pad + 'px', top: b[1] - pad + 'px', width: b[2] - b[0] + 2 * pad + 'px', height: b[3] - b[1] + 2 * pad + 'px', borderWidth: 1.5 / k + 'px' });
  const g = 24 / k;
  Object.assign(grip.style, { left: b[2] + pad - g / 2 + 'px', top: b[3] + pad - g / 2 + 'px', width: g + 'px', height: g + 'px', borderWidth: 2 / k + 'px' });
  // The menu stays the same size on screen at any zoom: above the box, or below it near the page top.
  const above = b[1] - pad > 70 / k;
  Object.assign(m.style, { left: Math.max(0, Math.min(b[0] - pad, PAGE_W - m.offsetWidth / k - 4)) + 'px', top: (above ? b[1] - pad - 8 / k : b[3] + pad + 14 / k) + 'px',
    transform: `scale(${1 / k})${above ? ' translateY(-100%)' : ''}` });
}
function menu() {
  const m = sel.el.querySelector('.lmenu');
  const kinds = new Set(sel.items.map(s => s.t));
  const row = (t, cols) => kinds.has(t) ? cols.map(c => `<button class="lc" data-t="${t}" data-c="${c}" style="background:${inkColor(c, t === 'hl')}" title="${t === 'hl' ? 'Highlighter' : 'Pen'} color"></button>`).join('') : '';
  m.innerHTML = row('pen', PEN_COLORS) + row('hl', HL_COLORS) +
    (sel.items.length ? '<span class="lsep"></span><button data-a="copy" title="Copy (a duplicate appears just below)">Copy</button><button data-a="del" title="Delete">Delete</button>' : '') +
    `<button data-a="send" title="Move or copy this to another notebook">To notebook…</button><button data-a="done" title="Done (Esc)" aria-label="Done">✓ Done</button>`;
  m.onpointerdown = e => e.stopPropagation();
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) recolor(b.dataset.t, b.dataset.c);
    else if (b.dataset.a === 'copy') copy();
    else if (b.dataset.a === 'del') del();
    else if (b.dataset.a === 'send') emit('lassoSend', { page: sel.page, strokes: sel.items.slice(), ...sel.more });
    else clear();
  };
}

// Move by (mx, my) and scale by k around (ox, oy), all in page coordinates.
const xf = (o, k, mx, my) => `translate(${mx} ${my}) translate(${o[0]} ${o[1]}) scale(${k}) translate(${-o[0]} ${-o[1]})`;
function dragger(handle, mode) {
  handle.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    handle.setPointerCapture(e.pointerId);
    const { page, items, box } = sel, [x0, y0] = page.toPage(e), o = [box[0], box[1]];
    const bw = Math.max(1, box[2] - box[0]), bh = Math.max(1, box[3] - box[1]);
    const base = new Map(items.map(s => [s, `translate(${offX(zoneOf(s))} ${page.dyOf(s)})`]));
    let mx = 0, my = 0, k = 1;
    page.busy = true;
    const move = ev => {
      const [x, y] = page.toPage(ev);
      if (mode === 'move') { mx = x - x0; my = y - y0; }
      else k = Math.min(6, Math.max(0.2, ((x - o[0]) * bw + (y - o[1]) * bh) / (bw * bw + bh * bh)));
      for (const s of items) els.get(s).setAttribute('transform', xf(o, k, mx, my) + ' ' + base.get(s));
      sel.el.style.transform = mode === 'move' ? `translate(${mx}px, ${my}px)` : '';
      if (mode === 'size') sel.el.querySelector('.lbox').style.width = (bw * k + 12) + 'px', sel.el.querySelector('.lbox').style.height = (bh * k + 12) + 'px';
    };
    const up = () => {
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
      page.busy = false;
      sel.el.style.transform = '';
      if (Math.abs(mx) < 1 && Math.abs(my) < 1 && Math.abs(k - 1) < 0.01) { for (const s of items) page.placeStroke(s); return place(); }
      const edit = items.map(s => ({ s, before: snap(s) }));
      for (const s of items) bake(page, s, o, k, mx, my);
      for (const ed of edit) ed.after = snap(ed.s);
      emit('undoPush', { page, edit });
      page.changed(); page.fit(); place();
    };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
}
// Write a move/resize into the stroke's points: page coordinates, then back to its (maybe new) column,
// re-anchored to the verse it now sits beside.
function bake(page, s, o, k, mx, my) {
  const a = absPts(page, s), p = s.p;
  for (let i = 0, j = 0; i < p.length; i += 3, j += 2) { p[i] = o[0] + k * (a[j] - o[0]) + mx; p[i + 1] = o[1] + k * (a[j + 1] - o[1]) + my; }
  const bb = bbox(p), z = zoneAtScreen((bb[0] + bb[2]) / 2), dx = offX(z);
  for (let i = 0; i < p.length; i += 3) { p[i] = r1(p[i] - dx); p[i + 1] = r1(p[i + 1]); }
  s.z = z; s.w = Math.round(s.w * k * 100) / 100; s.bb = bbox(p); delete s.vs; delete s.q;
  s.a = page.anchorAt((s.bb[1] + s.bb[3]) / 2);
  const el = els.get(s);
  el.setAttribute('d', strokeD(s));
  if (s.t === 'hl') el.setAttribute('stroke-width', s.w);
  page.placeStroke(s);
}

function recolor(t, c) {
  const { page, items } = sel, its = items.filter(s => s.t === t && s.c !== c);
  if (!its.length) return;
  const edit = its.map(s => ({ s, before: snap(s) }));
  for (const s of its) { s.c = c; els.get(s).setAttribute(t === 'hl' ? 'stroke' : 'fill', inkColor(c, t === 'hl')); }
  for (const ed of edit) ed.after = snap(ed.s);
  emit('undoPush', { page, edit });
  page.changed();
}
function copy() {
  const { page, items } = sel, o = [sel.box[0], sel.box[1]];
  const adds = items.map(s => { const n = structuredClone(s); n.a = s.a && { ...s.a }; return n; });
  for (const n of adds) { page.strokes.push(n); page.addStrokeEl(n); bake(page, n, o, 1, 24, 24); }
  emit('undoPush', { page, adds });
  page.changed(); page.fit();
  select(page, adds);
}
function del() {
  const { page, items } = sel;
  for (const s of items) { page.strokes.splice(page.strokes.indexOf(s), 1); els.get(s).remove(); }
  emit('undoPush', { del: items.map(s => ({ page, s })) });
  page.changed();
  clear();
}

export function clear() {
  if (draw) { clearTimeout(draw.timer); draw.el.remove(); draw = null; }
  if (sel) { sel.el.remove(); for (const m of sel.marked) m.classList.remove('lpick'); sel = null; }
}
export const hasSelection = () => !!sel;
export const deleteSelection = () => sel && sel.items.length && del();
on('tool', t => { if (t !== 'lasso') clear(); });
on('lassoClear', clear);
on('unload', p => { if ((sel && sel.page === p) || (draw && draw.page === p)) clear(); });
on('zoom', () => sel && place());
