// Input on the pages: pen/mouse draws, highlights, erases; fingers scroll, pan and pinch-zoom
// (unless "draw with finger" is on). Undo/redo works across chapters while they stay loaded.
import { wordAtPoint } from './words.js';
import { $, st, PAGE_W, toast, r1, r2, ZONE, offX, zoneAtScreen, zoneAt, zoneOf, clampX, on, emit, els, penButton, penState, hoverButton, airClick, ANDROID } from './core.js';
import { strokeD, bbox, HOLD_MS, pathLength, lineTo, scribbleHits, segDist, scribbleMode, snapSpan, tinyHl, HL_MIN } from './geometry.js';
import { textTap } from './textboxes.js';
import { noteTap } from './notes.js';
import { lassoDown, lassoMove, lassoEnd, lassoResume } from './lasso.js';
import { pressureOf, penWidth } from './pen.js';
import { eraseR } from './erasering.js';
import { scroller, setZoom, pageAtPoint } from './viewer.js';

let cur = null, liveRq = 0, holdT = 0;
const undoStack = [], redoStack = [];
const fingerDraws = () => document.body.classList.contains('fingerink');   // phone mode (ui.js)

const viewOnly = () => document.body.classList.contains('viewonly');       // phone, View button (ui.js)

// Forget undo steps for chapters that were scrolled away and unloaded.
// An undo step's target is a page or a sticky note's drawing (which has .page); both have
// strokes, addStrokeEl() and changed().
const own = t => t.page || t;
on('unload', p => {
  for (const s of [undoStack, redoStack]) for (let i = s.length - 1; i >= 0; i--)
    if ((s[i].page && own(s[i].page) === p) || (s[i].del && s[i].del.some(d => own(d.page) === p))) s.splice(i, 1);
});
on('undoPush', op => { undoStack.push(op); redoStack.length = 0; });

const SLACK = 5;                         // word snap: a pen may stray this far (about half a letter) into the next word
scroller.addEventListener('pointerdown', e => {
  if (e.target.closest('.tb, .sticky, .lsel, .smark, .othtap')) return;            // text boxes and sticky notes handle themselves
  if (st.readOnly || viewOnly()) { if (e.pointerType === 'touch') fingerDown(e); return; }   // "Just read" or the phone's View button: no marking
  if (e.pointerType === 'touch' && !fingerDraws()) return fingerDown(e);
  // Phone: a second finger while the first one highlights means scrolling, not ink. The stroke so far is
  // dropped and both fingers scroll/pinch from here (the first one is already captured by the scroller).
  if (e.pointerType === 'touch' && cur && cur._tid != null) {
    const f = cur._tf;
    if (cur.t) { cancelAnimationFrame(liveRq); liveRq = 0; clearTimeout(holdT); els.get(cur).remove(); cur._page.busy = false; }
    else if (cur.erase) return;                              // the eraser keeps what it did; ignore the second finger
    cur = null;
    fingerDown({ pointerId: f.id, clientX: f.x, clientY: f.y, timeStamp: e.timeStamp, pointerType: 'touch', target: scroller, width: 99 });
    return fingerDown(e);
  }
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const page = pageAtPoint(e.clientY);
  if (!page) return;
  e.preventDefault();
  const [x, y] = page.toPage(e);
  if (st.xw && x > PAGE_W) { if (e.target.closest('.ocol')) toast('That margin is from another notebook (view only). Tap its badge to open or copy it.'); return; }
  scroller.setPointerCapture(e.pointerId);
  // Pen side button, eraser end or the thumb eraser erase, whatever tool is picked.
  if (st.tool === 'erase' || penButton(e)) { startErase(e); return; }
  if (st.tool === 'text') return textTap(page, x, y);
  if (st.tool === 'note') return noteTap(page, x, y);
  if (st.tool === 'lasso') { cur = { lasso: true }; return lassoDown(page, x, y); }
  const t = st.tool;
  let z = zoneAt(page, x, y);
  // A highlighter started in the gap between margin and text is aimed at the text: without this the whole
  // stroke was squeezed onto the margin's edge as an invisible dot (easy to do with a finger on a phone).
  if (t === 'hl' && z === 'm' && (x - offX('m') > ZONE.m[1] || x - offX('m') < ZONE.m[0])) z = 't';
  // Straight highlighter on the Bible text: locked to the middle of the nearest line (length stays free).
  let snapY = t === 'hl' && st.hlStraight && z === 't' && localStorage.getItem('ib.hlSnap') !== '0' ? page.lineMidAt(y) : null;
  // "Underline marker" style: a thin band just under the words instead of the whole line.
  const under = snapY != null && localStorage.getItem('ib.hlStyle') === 'under';
  if (under) snapY = r1(snapY + (page.lineH || 30) * 0.36);
  cur = { t, z, c: st.color[t], w: under ? 7 : t === 'hl' ? st.hlWidth : penWidth(), p: [r1(clampX(x - offX(z), z)), r1(snapY ?? y), r2(pressureOf(e))] };
  if (t === 'hl') cur.f = 2;                               // color reaches a little past the pen (hlReach)
  if (snapY != null) cur.snapY = snapY;
  // The highlight's ends snap to whole words (Settings #hlWords), so neither a fingertip nor a pen cuts a word.
  if (snapY != null && localStorage.getItem('ib.hlWords') !== '0') {
    const lineY = page.lineMidAt(y), dx = offX('t');
    cur._words = lineY == null ? [] : page.wordEdgesAt(lineY).map(([a, b]) => [a - dx, b - dx]);
    cur._x0 = cur.p[0];
    cur._slack = e.pointerType === 'touch' ? 0 : SLACK;
    if (cur._words.length) cur.f = 1;                      // ends exactly on the word edges
    if (cur._words.length) cur.p[0] = r1(snapSpan(cur._words, cur._x0, cur._x0)[0]);
    if (cur._slack) cur._far = 0;                          // how far a pen or mouse moved: a tap isn't a highlight
  }
  if (e.pointerType === 'touch') { cur._tid = e.pointerId; cur._tf = { id: e.pointerId, x: e.clientX, y: e.clientY }; }
  cur._page = page; page.busy = true;
  const sup = supAt(e);
  // A quick tap on a verse number focuses it; with the Words tab open, a quick tap on a word looks it up.
  cur._tap = palmLike(e) ? null : sup ? { v: +sup.dataset.v, t: e.timeStamp } : wordsOpen() ? { word: true, cx: e.clientX, cy: e.clientY, t: e.timeStamp } : null;
  if (cur._tap) Object.assign(cur._tap, { x: e.clientX, y: e.clientY, mv: 0 });      // mv: how far it strayed, in screen px
  page.addStrokeEl(cur, true);
  drawLive();
});

// A lasso that ran off the screen carries on when the pen comes back (lasso.js). On the window, before anything
// else: coming back over the top bar or a sticky note mustn't press it.
addEventListener('pointerdown', e => {
  if ((e.pointerType === 'touch' && !fingerDraws()) || cur || !lassoResume(e)) return;
  e.preventDefault(); e.stopPropagation();
  scroller.setPointerCapture(e.pointerId);
  cur = { lasso: true };
}, true);

scroller.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) return fingerMove(e);
  if (!cur) return;
  if (cur.lasso) return lassoMove(e);
  if (cur._tap) cur._tap.mv = Math.max(cur._tap.mv, Math.hypot(e.clientX - cur._tap.x, e.clientY - cur._tap.y));
  const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
  if (cur.erase) { for (const ev of evs.length ? evs : [e]) eraseAt(ev); return; }
  // Side button pressed partway through a stroke: keep what was drawn (drop it if it's only a dot) and erase from here.
  if (penButton(e)) {
    const s0 = cur; cancelAnimationFrame(liveRq); liveRq = 0; clearTimeout(holdT);
    if (pathLength(s0.p) < 12) { els.get(s0).remove(); s0._page.busy = false; } else commitStroke(s0);
    startErase(e); return;
  }
  const page = cur._page;
  if (cur._tf && e.pointerId === cur._tid) { cur._tf.x = e.clientX; cur._tf.y = e.clientY; }
  if ((cur.t === 'hl' && st.hlStraight) || cur.straight) {   // straight: start point -> current point
    const [sx, sy] = page.toPage(e);
    if (cur._words && cur._words.length) {                  // word snap: both ends on word edges
      const x = clampX(sx - offX(cur.z), cur.z), [a, b] = snapSpan(cur._words, cur._x0, x, cur._slack);
      if (cur._far != null) cur._far = Math.max(cur._far, Math.abs(x - cur._x0));
      cur.p[0] = r1(a);
      cur.p = lineTo(cur.p, b, cur.snapY, 0.21);
      if (!liveRq) liveRq = requestAnimationFrame(drawLive);
      return;
    }
    // Snap level when close to horizontal (~12° for the highlighter, ~7° for the pen).
    cur.p = lineTo(cur.p, clampX(sx - offX(cur.z), cur.z), cur.snapY ?? sy, cur.t === 'hl' ? 0.21 : 0.12);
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
  // Where the browser expects the pen to be next (Chrome): drawn ahead of the tip until real points arrive, so
  // ink keeps up with a fast pen. Only shown live, never saved; capped so a wrong guess can't draw far.
  cur._pred = null;
  const pe = e.getPredictedEvents && e.getPredictedEvents();
  if (pe && pe.length) {
    const p = cur.p, n = p.length, ex = [];
    for (const ev of pe.slice(0, 3)) {
      const [sx, y] = page.toPage(ev), x = clampX(sx - offX(cur.z), cur.z);
      if (Math.hypot(x - p[n - 3], y - p[n - 2]) * st.k > 40) break;   // at most 40 screen px ahead
      ex.push(r1(x), r1(y), p[n - 1]);
    }
    if (ex.length) cur._pred = ex;
  }
  // Hold still for a moment and the stroke becomes a straight line (keep moving to place the end).
  // "Still" allows a few screen pixels of wobble: a pen held on glass never stops reporting tiny moves,
  // and restarting the timer on each of those meant the line never straightened on tablets.
  if (moved) {
    const p = cur.p, n = p.length, h = cur._hold;
    if (!h || Math.hypot(p[n - 3] - h[0], p[n - 2] - h[1]) * st.k > 5) {
      cur._hold = [p[n - 3], p[n - 2]];
      clearTimeout(holdT); holdT = setTimeout(straighten, HOLD_MS);
    }
  }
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
  els.get(cur).setAttribute('d', strokeD(cur._pred && !cur.straight ? { ...cur, p: cur.p.concat(cur._pred) } : cur));
}

function endPointer(e) {
  if (touches.has(e.pointerId)) return fingerUp(e);
  if (!cur) return;
  if (cur.lasso) { cur = null; return lassoEnd(e); }
  cancelAnimationFrame(liveRq); liveRq = 0; clearTimeout(holdT);
  if (cur.erase) {
    if (cur.removed.length) {
      undoStack.push({ del: cur.removed }); redoStack.length = 0;
      for (const page of new Set(cur.removed.map(d => d.page))) page.changed();
    }
  } else {
    const s = cur, page = s._page, vt = s._tap;
    delete s._page; delete s._tap; page.busy = false;
    // Measured from the pointer, not the stroke: a highlight snaps to whole words, so a tiny roll looks like a long one.
    const still = e.pointerType === 'touch' && !vt?.word ? 10 : Math.max(3, 4 * st.k);      // a fingertip rolls a little
    if (vt && e.timeStamp - vt.t < 400 && vt.mv < still) {
      if (vt.word) {
        const w = wordAtPoint(vt.cx, vt.cy);
        if (w) { els.get(s).remove(); cur = null; return emit('wordTap', { b: page.b, c: page.c, ...w }); }
      } else {
        els.get(s).remove(); cur = null;                    // not ink: a tap on a verse number
        return emit('verseTap', { b: page.b, c: page.c, v: vt.v });
      }
    }
    if (tinyHl(s) || s._far < HL_MIN) { els.get(s).remove(); cur = null; return; }   // a tap or slip, not a highlight
    drawLive();
    if (s.t === 'pen' && !s.straight && scribbleMode() !== 'off' && scribbleOut(s, page)) { cur = null; return; }
    commitStroke(s, page);
  }
  cur = null;
}
function commitStroke(s, page = s._page) {
  delete s._page; delete s._tap; delete s.straight; delete s._pred; delete s.snapY; delete s._hold; delete s._words; delete s._x0; delete s._slack; delete s._far; delete s._tid; delete s._tf;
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
// Scribble out: a quick back-and-forth over ink erases it and isn't kept itself (the rules are in geometry.js,
// scribbleHits). Over nothing, it stays as ink.
function scribbleOut(s, page) {
  const z = zoneOf(s), hits = scribbleHits(s, page.strokes.map(o => ({ o, dx: offX(zoneOf(o)) - offX(z), dy: page.dyOf(o) })), scribbleMode());
  if (!hits.length) return false;
  for (const { o } of hits) { page.strokes.splice(page.strokes.indexOf(o), 1); els.get(o).remove(); }
  els.get(s).remove();
  undoStack.push({ del: hits.map(h => ({ page, s: h.o })) }); redoStack.length = 0;
  page.changed();
  return true;
}
// Side button held (buttons 2, or button 2 on the press) or the eraser end (buttons 32 / button 5).
// Some devices only report the button while the pen hovers and drop it on contact, so a hover with the
// button held is remembered until the pen touches down (or hovers again without it).
// On the window, so it also works in an open sticky note. The pen "leaves" just before it touches, so the button
// still counts for a moment after that (penButton in core.js).
addEventListener('pointermove', e => {
  if (e.pointerType !== 'pen' || penState.down) return;
  if (ANDROID) { if (airClick(e)) emit('penDouble'); return; }        // there the button is for double-clicks (core.js)
  penState.hover = hoverButton(e);
  if (penState.hover) penState.at = e.timeStamp;
}, true);
addEventListener('pointerout', e => {
  if (e.pointerType !== 'pen' || e.relatedTarget) return;
  if (penState.hover) penState.at = e.timeStamp;
  penState.hover = false;
}, true);
addEventListener('pointerdown', e => {
  if (e.pointerType !== 'pen') return;
  // On Android the button can arrive as a press in the air (no pressure). It isn't a touch, so nothing may draw from it.
  if (!e.pressure && ANDROID) { airClick(e); e.preventDefault(); e.stopImmediatePropagation(); return; }
  penState.erasing = penButton(e); penState.down = true;
}, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
  if (e.pointerType !== 'pen') return;
  if (!penState.down) { if (ANDROID && airClick(e)) emit('penDouble'); penState.hover = false; penState.at = -1e9; return; }      // only the button, let go in the air
  penState.down = penState.erasing = penState.hover = false; penState.at = -1e9; penState.pressed = -1; penState.clicked = -1e9;
}, true);
// The verse number under a tap. A dotted one (footnote) is small for a fingertip, so a finger landing close to it
// counts too, unless a tap there means something else (looking up a word, placing text or a sticky note).
function supAt(e) {
  const hit = e.target.closest && e.target.closest('sup[data-v]');
  if (hit || e.pointerType !== 'touch' || wordsOpen() || st.tool === 'text' || st.tool === 'note') return hit;
  let best = null, d = onPhone() ? 24 : 16;
  const page = pageAtPoint(e.clientY); if (!page) return null;
  for (const s of page.text.querySelectorAll('sup.hasfn')) {
    const r = s.getBoundingClientRect(), k = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom));
    if (k < d) { d = k; best = s; }
  }
  return best;
}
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
function eraseHit(cx, cy) {
  const page = pageAtPoint(cy); if (!page) return;
  const [sx, y] = page.toPage({ clientX: cx, clientY: cy });
  const R = eraseR();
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
function applyEdit(op, which) { for (const e of op.edit) { Object.assign(e.s, e[which]); delete e.s.vs; delete e.s.q; redraw(op.page, e.s); } op.page.changed(); op.page.fit(); }

export function undo() {
  emit('lassoClear');
  const op = undoStack.pop(); if (!op) return;
  if (op.run) { op.run.undo(); redoStack.push(op); return; }          // moved to another notebook (transfer.js)
  if (op.add) { op.page.strokes.splice(op.page.strokes.indexOf(op.add), 1); els.get(op.add).remove(); op.page.changed(); }
  else if (op.adds) { for (const s of op.adds) { op.page.strokes.splice(op.page.strokes.indexOf(s), 1); els.get(s).remove(); } op.page.changed(); }
  else if (op.edit) applyEdit(op, 'before');
  else for (const { page, s } of op.del) { page.strokes.push(s); page.addStrokeEl(s); page.changed(); }
  redoStack.push(op);
  reveal(op);
}
export function redo() {
  emit('lassoClear');
  const op = redoStack.pop(); if (!op) return;
  if (op.run) { op.run.redo(); undoStack.push(op); return; }
  if (op.add) { op.page.strokes.push(op.add); op.page.addStrokeEl(op.add); op.page.changed(); }
  else if (op.adds) { for (const s of op.adds) { op.page.strokes.push(s); op.page.addStrokeEl(s); } op.page.changed(); op.page.fit(); }
  else if (op.edit) applyEdit(op, 'after');
  else for (const { page, s } of op.del) { page.strokes.splice(page.strokes.indexOf(s), 1); els.get(s).remove(); page.changed(); }
  undoStack.push(op);
  reveal(op);
}

// Undo/redo of something that isn't on screen: scroll to it, and offer a button back to where you were.
let back = null, backT = 0;
function reveal(op) {
  const items = op.add ? [{ page: op.page, s: op.add }] : op.adds ? op.adds.map(s => ({ page: op.page, s }))
    : op.edit ? op.edit.map(e => ({ page: op.page, s: e.s })) : op.del || [];
  const hits = items.filter(it => !it.page.page && it.page.el && it.s.bb);   // sticky-note drawings are on screen already
  if (!hits.length) return;
  let top = Infinity, bot = -Infinity;
  for (const { page, s } of hits) { const dy = page.dyOf(s), y0 = page.el.offsetTop + s.bb[1] + dy, y1 = page.el.offsetTop + s.bb[3] + dy; top = Math.min(top, y0); bot = Math.max(bot, y1); }
  top *= st.k; bot *= st.k;
  const vt = scroller.scrollTop, vh = scroller.clientHeight;
  if (bot > vt + 20 && top < vt + vh - 20) return;                     // already (partly) in view
  if (!back) back = { y: vt, x: scroller.scrollLeft };
  scroller.scrollTo({ top: Math.max(0, (top + bot) / 2 - vh / 2), behavior: 'smooth' });
  let b = $('#undoBack');
  if (!b) {
    b = document.createElement('button'); b.id = 'undoBack'; b.textContent = '↩ Back to where I was reading';
    b.onclick = () => { if (back) scroller.scrollTo({ top: back.y, left: back.x, behavior: 'smooth' }); hideBack(); };
    document.body.append(b);
  }
  b.hidden = false;
  clearTimeout(backT); backT = setTimeout(hideBack, 20000);
}
function hideBack() { back = null; clearTimeout(backT); const b = $('#undoBack'); if (b) b.hidden = true; }

// ---- fingers: 1 = scroll/pan, 2 = pinch zoom + pan
const touches = new Map();
let fling = 0, vel = { x: 0, y: 0 }, lastMove = 0, tap = null, pinch = null;
const center = () => { const v = [...touches.values()]; return [(v[0].x + v[1].x) / 2, (v[0].y + v[1].y) / 2]; };
const spread = () => { const v = [...touches.values()]; return Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y); };

// Scroll strip (shown while the finger highlights): dragging it scrolls the page like a finger normally does.
let line = null;                         // a finger's direction while the page slides only to show other margins
const rail = $('#scrollRail'), railIds = new Set();
rail.addEventListener('pointerdown', e => { e.preventDefault(); railIds.add(e.pointerId); fingerDown(e); tap = null; });
rail.addEventListener('contextmenu', e => e.preventDefault());
// Palm guard: a finger tap on a verse number or word only counts when it can't be a resting palm, i.e. not a
// big contact, not while the pen is near or was just used, not with another finger down, and the setting is on.
// (On a phone nothing rests on the screen, and a plain fingertip often counts as big, so size isn't checked there.)
const onPhone = () => document.body.classList.contains('simple');
let lastPen = -1e9;
for (const t of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(t, e => { if (e.pointerType === 'pen') lastPen = e.timeStamp; }, true);
export const palmLike = e => e.pointerType === 'touch' && (localStorage.getItem('ib.fingerVerse') === '0'
  || e.timeStamp - lastPen < 2500 || (!onPhone() && Math.max(e.width || 0, e.height || 0) > 30));
function fingerDown(e) {
  scroller.setPointerCapture(e.pointerId);
  cancelAnimationFrame(fling);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  vel = { x: 0, y: 0 }; line = st.slideLine ? { x: 0, y: 0 } : null;
  tap = touches.size === 1 && !palmLike(e) ? { x: e.clientX, y: e.clientY, t: e.timeStamp, sup: supAt(e) } : null;
  if (touches.size === 2) { const [cx, cy] = center(); pinch = { cx, cy, d: spread() }; }
}
function fingerMove(e) {
  const f = touches.get(e.pointerId);
  let dx = e.clientX - f.x, dy = e.clientY - f.y;
  f.x = e.clientX; f.y = e.clientY;
  if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
  if (touches.size === 1) {
    if (line) {                                              // up and down or sideways, whichever the finger starts with
      line.x += Math.abs(dx); line.y += Math.abs(dy);
      if (!line.go && Math.max(line.x, line.y) > 6) line.go = line.x > line.y * 1.5 ? 'x' : 'y';
      if (line.go === 'x') dy = 0; else dx = 0;
    }
    if (st.slide && !railIds.has(e.pointerId)) scroller.scrollLeft -= dx;
    scroller.scrollTop -= dy;
    const dt = Math.max(1, e.timeStamp - lastMove);
    vel = { x: 0.7 * dx / dt * 16 + 0.3 * vel.x, y: 0.7 * dy / dt * 16 + 0.3 * vel.y };
    lastMove = e.timeStamp;
  } else if (touches.size === 2 && pinch) {
    const [cx, cy] = center(), d = spread();
    const sr = scroller.getBoundingClientRect();
    if (!st.lock && pinch.d > 0) setZoom(st.zoom * d / pinch.d, cx - sr.left, cy - sr.top);
    if (st.slide) scroller.scrollLeft -= cx - pinch.cx;
    scroller.scrollTop -= cy - pinch.cy;
    pinch = { cx, cy, d };
  }
}
function fingerUp(e) {
  touches.delete(e.pointerId);
  if (railIds.delete(e.pointerId)) vel.x = 0;
  if (touches.size === 1) { pinch = null; vel = { x: 0, y: 0 }; return; }
  if (touches.size) return;
  if (tap && tap.sup && e.timeStamp - tap.t < 350) {      // finger tap on a verse number
    const page = pageAtPoint(e.clientY), v = +tap.sup.dataset.v; tap = null;
    if (page) emit('verseTap', { b: page.b, c: page.c, v });
    return;
  }
  if (tap && e.timeStamp - tap.t < 350 && (viewOnly() || (st.tool !== 'text' && st.tool !== 'note'))) {   // finger tap on a word
    if (viewOnly() && !wordsOpen()) { tap = null; return; }                              // reading on the phone: a stray tap opens nothing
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
    if (st.slide) scroller.scrollLeft -= vx;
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
