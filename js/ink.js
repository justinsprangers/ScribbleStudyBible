// Input on the pages: pen/mouse draws, highlights, erases; fingers scroll, pan and pinch-zoom
// (unless "draw with finger" is on). Undo/redo works across chapters while they stay loaded.
import { wordAtPoint } from './words.js';
import { $, st, r1, r2, offX, zoneAtScreen, zoneOf, clampX, on, emit, els } from './core.js';
import { strokeD, bbox, HOLD_MS, pathLength, lineTo } from './geometry.js';
import { textTap } from './textboxes.js';
import { noteTap } from './notes.js';
import { lassoDown, lassoMove, lassoEnd } from './lasso.js';
import { scroller, setZoom, pageAtPoint } from './viewer.js';

let cur = null, liveRq = 0, holdT = 0;
const undoStack = [], redoStack = [];
const pressureOf = e => e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5;
const fingerDraws = () => $('#fingerDraw').checked;

// Forget undo steps for chapters that were scrolled away and unloaded.
// An undo step's target is a page or a sticky note's drawing (which has .page); both have
// strokes, addStrokeEl() and changed().
const own = t => t.page || t;
on('unload', p => {
  for (const s of [undoStack, redoStack]) for (let i = s.length - 1; i >= 0; i--)
    if ((s[i].page && own(s[i].page) === p) || (s[i].del && s[i].del.some(d => own(d.page) === p))) s.splice(i, 1);
});
on('undoPush', op => { undoStack.push(op); redoStack.length = 0; });

scroller.addEventListener('pointerdown', e => {
  if (e.target.closest('.tb, .sticky, .lsel, .smark')) return;            // text boxes and sticky notes handle themselves
  if (st.readOnly) { if (e.pointerType === 'touch') fingerDown(e); return; }   // "Just read": nothing to write on
  if (e.pointerType === 'touch' && !fingerDraws()) return fingerDown(e);
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const page = pageAtPoint(e.clientY);
  if (!page) return;
  e.preventDefault();
  scroller.setPointerCapture(e.pointerId);
  const [x, y] = page.toPage(e);
  // Pen side button, eraser end or the thumb eraser erase, whatever tool is picked.
  if (st.tool === 'erase' || penButton(e)) { startErase(e); return; }
  if (st.tool === 'text') return textTap(page, x, y);
  if (st.tool === 'note') return noteTap(page, x, y);
  if (st.tool === 'lasso') { cur = { lasso: true }; return lassoDown(page, x, y); }
  const t = st.tool, z = zoneAtScreen(x);
  cur = { t, z, c: st.color[t], w: t === 'hl' ? st.hlWidth : st.width, p: [r1(clampX(x - offX(z), z)), r1(y), r2(pressureOf(e))] };
  cur._page = page; page.busy = true;
  const sup = e.target.closest && e.target.closest('sup[data-v]');
  // A quick tap on a verse number focuses it; with the Words tab open, a quick tap on a word looks it up.
  cur._tap = sup ? { v: +sup.dataset.v, t: e.timeStamp } : wordsOpen() ? { word: true, cx: e.clientX, cy: e.clientY, t: e.timeStamp } : null;
  page.addStrokeEl(cur, true);
  drawLive();
});

scroller.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) return fingerMove(e);
  if (!cur) return;
  if (cur.lasso) return lassoMove(e);
  const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
  if (cur.erase) { for (const ev of evs.length ? evs : [e]) eraseAt(ev); return; }
  // Side button pressed partway through a stroke: keep what was drawn (drop it if it's only a dot) and erase from here.
  if (penButton(e)) {
    const s0 = cur; cancelAnimationFrame(liveRq); liveRq = 0; clearTimeout(holdT);
    if (pathLength(s0.p) < 12) { els.get(s0).remove(); s0._page.busy = false; } else commitStroke(s0);
    startErase(e); return;
  }
  const page = cur._page;
  if ((cur.t === 'hl' && st.hlStraight) || cur.straight) {   // straight: start point -> current point
    const [sx, sy] = page.toPage(e);
    // Snap level when close to horizontal (~12° for the highlighter, ~7° for the pen).
    cur.p = lineTo(cur.p, clampX(sx - offX(cur.z), cur.z), sy, cur.t === 'hl' ? 0.21 : 0.12);
    if (!liveRq) liveRq = requestAnimationFrame(drawLive);
    return;
  }
  let moved = false;
  for (const ev of evs.length ? evs : [e]) {
    const [sx, y] = page.toPage(ev), x = clampX(sx - offX(cur.z), cur.z), p = cur.p, n = p.length;
    if (Math.hypot(x - p[n - 3], y - p[n - 2]) < 0.8) continue;
    p.push(r1(x), r1(y), r2(pressureOf(ev)));
    moved = true;
  }
  // Hold still for a moment and the stroke becomes a straight line (keep moving to place the end).
  if (moved) { clearTimeout(holdT); holdT = setTimeout(straighten, HOLD_MS); }
  if (!liveRq) liveRq = requestAnimationFrame(drawLive);
});

function straighten() {
  if (!cur || cur.erase || cur.straight || pathLength(cur.p) < 30) return;
  const p = cur.p, n = p.length;
  cur.straight = true;
  cur.p = lineTo(p, p[n - 3], p[n - 2], cur.t === 'hl' ? 0.21 : 0.12);
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
  drawLive();
}

function drawLive() {
  liveRq = 0;
  if (!cur || cur.erase) return;
  els.get(cur).setAttribute('d', strokeD(cur));
}

function endPointer(e) {
  if (touches.has(e.pointerId)) return fingerUp(e);
  if (!cur) return;
  if (cur.lasso) { cur = null; return lassoEnd(); }
  cancelAnimationFrame(liveRq); liveRq = 0; clearTimeout(holdT);
  if (cur.erase) {
    if (cur.removed.length) {
      undoStack.push({ del: cur.removed }); redoStack.length = 0;
      for (const page of new Set(cur.removed.map(d => d.page))) page.changed();
    }
  } else {
    const s = cur, page = s._page, vt = s._tap;
    delete s._page; delete s._tap; page.busy = false;
    const bb = bbox(s.p);
    if (vt && e.timeStamp - vt.t < 400 && bb[2] - bb[0] < 4 && bb[3] - bb[1] < 4) {
      if (vt.word) {
        const w = wordAtPoint(vt.cx, vt.cy);
        if (w) { els.get(s).remove(); cur = null; return emit('wordTap', { b: page.b, c: page.c, ...w }); }
      } else {
        els.get(s).remove(); cur = null;                    // not ink: a tap on a verse number
        return emit('verseTap', { b: page.b, c: page.c, v: vt.v });
      }
    }
    drawLive();
    if (s.t === 'pen' && !s.straight && $('#scribbleErase').checked && scribbleOut(s, page)) { cur = null; return; }
    commitStroke(s, page);
  }
  cur = null;
}
function commitStroke(s, page = s._page) {
  delete s._page; delete s._tap; delete s.straight;
  page.busy = false;
  els.get(s).setAttribute('d', strokeD(s));
  s.bb = bbox(s.p);
  s.a = page.anchorAt((s.bb[1] + s.bb[3]) / 2);
  page.placeStroke(s);
  page.strokes.push(s);
  undoStack.push({ page, add: s }); redoStack.length = 0;
  page.changed();
  page.fit();
}
// Scribble out: a quick back-and-forth pen zigzag (5+ sharp turns, the path far longer than its box)
// deletes the ink it covers and is not kept itself. A zigzag over nothing stays as ink.
function isScribble(p) {
  const n = p.length / 3; if (n < 12) return false;
  const bb = bbox(p), w = bb[2] - bb[0], h = bb[3] - bb[1];
  if (Math.max(w, h) < 12 || pathLength(p) < 3.5 * Math.hypot(w, h)) return false;
  // count sharp reversals along the main axis
  const ax = w >= h ? 0 : 1, minAmp = Math.max(w, h) * 0.3;
  let dir = 0, ext = p[ax], turns = 0;
  for (let i = 3; i < p.length; i += 3) {
    const v = p[i + ax];
    if (!dir) { if (Math.abs(v - ext) >= minAmp) { dir = Math.sign(v - ext); ext = v; } else if (Math.abs(v - p[ax]) < 1) ext = p[ax]; continue; }
    if ((v - ext) * dir > 0) ext = v;
    else if ((ext - v) * dir >= minAmp) { turns++; dir = -dir; ext = v; }
  }
  return turns >= 5;
}
// A scribble anywhere in the stroke counts: scribble in one spot, then keep going with a line, and the
// whole path erases what it touches. Look at stretches of the stroke for one that is a scribble.
function hasScribble(p) {
  if (isScribble(p)) return true;
  const n = p.length / 3, step = Math.max(1, Math.floor(n / 60));
  for (let i = 0; i + 12 <= n; i += step)
    for (let j = i + 12; j <= n; j += step) {
      const q = p.slice(i * 3, j * 3);
      if (isScribble(q)) return true;
      if (pathLength(q) > 1500) break;
    }
  return false;
}
function scribbleOut(s, page) {
  if (!hasScribble(s.p)) return false;
  // sample the scribble every ~3 units along its path (its points alone can step over a thin line)
  const z = zoneOf(s), removed = [], q = [];
  for (let k = 0; k + 3 < s.p.length; k += 3) {
    const [ax, ay, bx, by] = [s.p[k], s.p[k + 1], s.p[k + 3], s.p[k + 4]], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
    for (let i = 0; i < n; i++) q.push(ax + (bx - ax) * i / n, ay + (by - ay) * i / n);
  }
  for (let i = page.strokes.length - 1; i >= 0; i--) {
    const o = page.strokes[i], dy = page.dyOf(o), b = o.bb, r = 4 + o.w / 2, sh = offX(zoneOf(o)) - offX(z);
    const sb = bbox(s.p);
    if (sb[2] < b[0] + sh - r || sb[0] > b[2] + sh + r || sb[3] < b[1] + dy - r || sb[1] > b[3] + dy + r) continue;
    const p = o.p; let hit = false;
    for (let k = 0; !hit && k < q.length; k += 2) {
      const x = q[k] - sh, y = q[k + 1] - dy;
      if (p.length < 6) hit = Math.hypot(p[0] - x, p[1] - y) < r;
      for (let j = 0; !hit && j + 5 < p.length; j += 3) hit = segDist(x, y, p[j], p[j + 1], p[j + 3], p[j + 4]) < r;
    }
    if (hit) { removed.push({ page, s: o }); page.strokes.splice(i, 1); els.get(o).remove(); }
  }
  if (!removed.length) return false;
  els.get(s).remove();
  undoStack.push({ del: removed }); redoStack.length = 0;
  page.changed();
  return true;
}
// Side button held (buttons 2, or button 2 on the press) or the eraser end (buttons 32 / button 5).
// Some devices only report the button while the pen hovers and drop it on contact, so a hover with the
// button held is remembered until the pen touches down (or hovers again without it).
let hoverBtn = false;
export const thumb = { held: false, used: false };   // the on-screen thumb eraser (ui.js)
const penButton = e => (thumb.held && e.pointerType !== 'touch' && (thumb.used = true)) ||
  (e.pointerType === 'pen' && (!!(e.buttons & 34) || e.button === 2 || e.button === 5 || (e.type === 'pointerdown' && hoverBtn)));
scroller.addEventListener('pointermove', e => { if (e.pointerType === 'pen' && !cur && !e.pressure) hoverBtn = !!(e.buttons & 34); }, true);
scroller.addEventListener('pointerleave', e => { if (e.pointerType === 'pen') hoverBtn = false; });
function startErase(e) { cur = { erase: true, removed: [], last: null }; eraseAt(e); }
scroller.addEventListener('pointerup', endPointer);
scroller.addEventListener('pointercancel', endPointer);
scroller.addEventListener('contextmenu', e => e.preventDefault());

// The eraser sweeps the path between pointer events (so a fast swipe doesn't skip ink) and tests each
// stroke's segments, not just its points (straight lines are stored as only their two ends).
function eraseAt(e) {
  const x1 = e.clientX, y1 = e.clientY, last = cur.last || [x1, y1];
  cur.last = [x1, y1];
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - last[0], y1 - last[1]) / 4));
  for (let i = 1; i <= n; i++) eraseHit(last[0] + (x1 - last[0]) * i / n, last[1] + (y1 - last[1]) * i / n);
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function eraseHit(cx, cy) {
  const page = pageAtPoint(cy); if (!page) return;
  const [sx, y] = page.toPage({ clientX: cx, clientY: cy });
  const R = 9 / Math.min(st.k, 1.5) * 1.2;
  for (let i = page.strokes.length - 1; i >= 0; i--) {
    const s = page.strokes[i], dy = page.dyOf(s), b = s.bb, r = R + s.w / 2, x = sx - offX(zoneOf(s));
    if (x < b[0] - r || x > b[2] + r || y < b[1] + dy - r || y > b[3] + dy + r) continue;
    const p = s.p, yy = y - dy;
    let hit = p.length < 6 && Math.hypot(p[0] - x, p[1] - yy) < r;
    for (let j = 0; !hit && j + 5 < p.length; j += 3) hit = segDist(x, yy, p[j], p[j + 1], p[j + 3], p[j + 4]) < r;
    if (hit) { cur.removed.push({ page, s }); page.strokes.splice(i, 1); els.get(s).remove(); }
  }
}

// Lasso edits: {page, edit: [{s, before, after}]} (move, resize, recolor) and {page, adds: [...]} (copy).
function redraw(page, s) { const el = els.get(s); if (el) el.remove(); page.addStrokeEl(s); }
function applyEdit(op, which) { for (const e of op.edit) { Object.assign(e.s, e[which]); delete e.s.vs; redraw(op.page, e.s); } op.page.changed(); op.page.fit(); }

export function undo() {
  emit('lassoClear');
  const op = undoStack.pop(); if (!op) return;
  if (op.add) { op.page.strokes.splice(op.page.strokes.indexOf(op.add), 1); els.get(op.add).remove(); op.page.changed(); }
  else if (op.adds) { for (const s of op.adds) { op.page.strokes.splice(op.page.strokes.indexOf(s), 1); els.get(s).remove(); } op.page.changed(); }
  else if (op.edit) applyEdit(op, 'before');
  else for (const { page, s } of op.del) { page.strokes.push(s); page.addStrokeEl(s); page.changed(); }
  redoStack.push(op);
}
export function redo() {
  emit('lassoClear');
  const op = redoStack.pop(); if (!op) return;
  if (op.add) { op.page.strokes.push(op.add); op.page.addStrokeEl(op.add); op.page.changed(); }
  else if (op.adds) { for (const s of op.adds) { op.page.strokes.push(s); op.page.addStrokeEl(s); } op.page.changed(); op.page.fit(); }
  else if (op.edit) applyEdit(op, 'after');
  else for (const { page, s } of op.del) { page.strokes.splice(page.strokes.indexOf(s), 1); els.get(s).remove(); page.changed(); }
  undoStack.push(op);
}

// ---- fingers: 1 = scroll/pan, 2 = pinch zoom + pan
const touches = new Map();
let fling = 0, vel = { x: 0, y: 0 }, lastMove = 0, tap = null, pinch = null;
const center = () => { const v = [...touches.values()]; return [(v[0].x + v[1].x) / 2, (v[0].y + v[1].y) / 2]; };
const spread = () => { const v = [...touches.values()]; return Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y); };

function fingerDown(e) {
  scroller.setPointerCapture(e.pointerId);
  cancelAnimationFrame(fling);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  vel = { x: 0, y: 0 };
  tap = touches.size === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp, sup: e.target.closest && e.target.closest('sup[data-v]') } : null;
  if (touches.size === 2) { const [cx, cy] = center(); pinch = { cx, cy, d: spread() }; }
}
function fingerMove(e) {
  const f = touches.get(e.pointerId);
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  f.x = e.clientX; f.y = e.clientY;
  if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
  if (touches.size === 1) {
    if (!st.lock) scroller.scrollLeft -= dx;
    scroller.scrollTop -= dy;
    const dt = Math.max(1, e.timeStamp - lastMove);
    vel = { x: 0.7 * dx / dt * 16 + 0.3 * vel.x, y: 0.7 * dy / dt * 16 + 0.3 * vel.y };
    lastMove = e.timeStamp;
  } else if (touches.size === 2 && pinch) {
    const [cx, cy] = center(), d = spread();
    const sr = scroller.getBoundingClientRect();
    if (!st.lock && pinch.d > 0) setZoom(st.zoom * d / pinch.d, cx - sr.left, cy - sr.top);
    if (!st.lock) scroller.scrollLeft -= cx - pinch.cx;
    scroller.scrollTop -= cy - pinch.cy;
    pinch = { cx, cy, d };
  }
}
function fingerUp(e) {
  touches.delete(e.pointerId);
  if (touches.size === 1) { pinch = null; vel = { x: 0, y: 0 }; return; }
  if (touches.size) return;
  if (tap && tap.sup && e.timeStamp - tap.t < 350) {      // finger tap on a verse number
    const page = pageAtPoint(e.clientY), v = +tap.sup.dataset.v; tap = null;
    if (page) emit('verseTap', { b: page.b, c: page.c, v });
    return;
  }
  if (tap && e.timeStamp - tap.t < 350 && st.tool !== 'text' && st.tool !== 'note') {   // finger tap on a word
    const w = wordAtPoint(e.clientX, e.clientY), page = w && pageAtPoint(e.clientY); tap = null;
    if (page) emit('wordTap', { b: page.b, c: page.c, ...w });
    return;
  }
  if (tap && e.timeStamp - tap.t < 350 && (st.tool === 'text' || st.tool === 'note')) {
    tap = null;
    const page = pageAtPoint(e.clientY);
    if (page) { const [x, y] = page.toPage(e); (st.tool === 'text' ? textTap : noteTap)(page, x, y); }
    return;
  }
  if (e.timeStamp - lastMove > 80) return;
  let { x: vx, y: vy } = vel;
  const go = () => {
    if (Math.abs(vx) < 0.3 && Math.abs(vy) < 0.3) return;
    if (!st.lock) scroller.scrollLeft -= vx;
    scroller.scrollTop -= vy;
    vx *= 0.95; vy *= 0.95;
    fling = requestAnimationFrame(go);
  };
  fling = requestAnimationFrame(go);
}

// Ctrl + wheel (and touchpad pinch) zooms; plain wheel scrolls as usual.
scroller.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const sr = scroller.getBoundingClientRect();
  setZoom(st.zoom * Math.exp(-e.deltaY * 0.0025), e.clientX - sr.left, e.clientY - sr.top);
}, { passive: false });

function wordsOpen() { return !$('#study').hidden && !!document.querySelector('#sttabs [data-tab=words].on'); }
