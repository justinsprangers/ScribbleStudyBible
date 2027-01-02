// Put a bookmark or ribbon on the verse you mean: drag it from My Stuff (or drag its tab on the page's edge), and it
// snaps to the verse under your pen or finger, which lights up with its name above it. A tap instead of a drag
// waits for a tap on the verse. Near the top or bottom edge the page scrolls along.
import { $, st, refName, show, toast, ask } from './core.js';
import { marks, saveMarks, RIBBON_COLORS, BOOKMARK_COLOR } from './marks.js';
import { scroller, pageAtPoint, reading } from './viewer.js';

const EDGE = 56, HOLD = 380;
const refOf = p => `${refName(p.b, p.c)}:${p.v}`;
let drag = null, pick = null, raf = 0;                     // drag: {id, item, x, y, at}; pick: the item waiting for a tap

const box = document.createElement('div');
box.id = 'markDrag'; box.hidden = true;
box.innerHTML = '<div id="mdHits"></div><div id="mdTab" class="mktab"></div><div id="mdLabel" role="status"></div><div id="mdBar" role="status"><span></span><button>Cancel</button></div>';
document.body.append(box);
const [hits, tabEl, label, bar] = box.children;
bar.querySelector('button').onclick = () => stop();

// ---- which verse
// Chapter text can hold several verses on one line, so this looks at where each verse number stands. In the margin
// (left or right of the text) it's the verse that starts on that line, or the one running through it.
export function verseAtPoint(page, x, y) {
  const lh = (page.lineH || 30) * st.k, t = page.text.getBoundingClientRect(), inText = x >= t.left - 4 && x <= t.right + 4;
  const sups = [...page.text.querySelectorAll('sup[data-v]')];
  let best = sups[0];
  for (const s of sups) {
    const r = s.getBoundingClientRect(); if (!r.width) continue;
    const mid = r.top + r.height / 2 + lh * 0.12;
    if (mid < y - lh / 2) { best = s; continue; }
    if (mid > y + lh / 2) break;
    if (!inText) { best = s; break; }
    if (r.left - 3 <= x) best = s; else break;
  }
  return best ? { v: +best.dataset.v, sup: best } : { v: 1, sup: null };
}
// The verse's lines on screen, one box per line.
function linesOf(page, sup) {
  if (!sup) return [];
  const sups = [...page.text.querySelectorAll('sup[data-v]')], next = sups[sups.indexOf(sup) + 1], r = document.createRange();
  r.setStartBefore(sup); if (next) r.setEndBefore(next); else r.setEndAfter(page.text.lastChild);
  const lh = (page.lineH || 30) * st.k, out = [];
  for (const q of r.getClientRects()) {
    if (q.height > lh * 1.5 || q.width < 1) continue;       // a whole paragraph's box
    const l = out.find(o => Math.abs((o.top + o.bottom) / 2 - (q.top + q.bottom) / 2) < lh * 0.5);
    if (l) { l.left = Math.min(l.left, q.left); l.right = Math.max(l.right, q.right); l.top = Math.min(l.top, q.top); l.bottom = Math.max(l.bottom, q.bottom); }
    else out.push({ left: q.left, right: q.right, top: q.top, bottom: q.bottom });
  }
  return out;
}

// ---- showing it
function aim() {
  const { x, y } = drag, s = scroller.getBoundingClientRect(), on = x >= s.left && x <= s.right && y >= s.top && y <= s.bottom;
  const page = on ? pageAtPoint(y) : null;
  drag.at = null; hits.innerHTML = '';
  tabEl.style.background = drag.item.color;
  let tx = x - 11, ty = y - 17, text = 'Drop it on a verse';
  if (page) {
    const { v, sup } = verseAtPoint(page, x, y), p = page.el.getBoundingClientRect(), lines = linesOf(page, sup);
    drag.at = { b: page.b, c: page.c, v };
    text = refOf(drag.at);
    hits.innerHTML = lines.filter(l => l.bottom > s.top && l.top < s.bottom)
      .map(l => `<i style="left:${l.left - 3}px;top:${Math.max(l.top, s.top)}px;width:${l.right - l.left + 6}px;height:${Math.min(l.bottom, s.bottom) - Math.max(l.top, s.top)}px"></i>`).join('');
    tx = Math.min(p.left + (drag.item.ribbon ? 1028 : 1054) * st.k, s.right - 26);
    ty = Math.max(s.top, Math.min((lines[0] ? lines[0].top : y) - 4 * st.k, s.bottom - 34));
  }
  tabEl.style.transform = `translate(${tx}px, ${ty}px)`;
  label.textContent = text;
  const w = label.offsetWidth, h = label.offsetHeight, up = y - h - 34;      // above the fingertip, or below it at the top
  label.style.transform = `translate(${Math.max(6, Math.min(x - w / 2, innerWidth - w - 6))}px, ${up > 4 ? up : y + 34}px)`;
}
function roll() {
  raf = 0; if (!drag) return;
  const s = scroller.getBoundingClientRect(), { x, y } = drag;
  let d = 0;
  if (x >= s.left && x <= s.right && y >= s.top && y <= s.bottom) d = y < s.top + EDGE ? -(s.top + EDGE - y) : y > s.bottom - EDGE ? y - s.bottom + EDGE : 0;
  if (d && drag.moved) { scroller.scrollTop += d * 0.25; aim(); }
  raf = requestAnimationFrame(roll);
}
function begin(item, e, moved = true) {
  drag = { id: e.pointerId, item, x: e.clientX, y: e.clientY, at: null, moved };
  document.body.classList.add('markdrag');
  box.hidden = false; bar.hidden = true; tabEl.hidden = label.hidden = false;
  aim(); if (!raf) raf = requestAnimationFrame(roll);
}
function stop() {
  drag = pick = null; box.hidden = true; hits.innerHTML = '';
  document.body.classList.remove('markdrag');
}
function waitTap(item) {
  pick = item; box.hidden = false; bar.hidden = false; tabEl.hidden = label.hidden = true; hits.innerHTML = '';
  bar.firstChild.textContent = `Tap the verse for ${item.name}`;
  document.body.classList.add('markdrag');
}

// ---- putting it there
const spot = (m, p) => m.b === p.b && m.c === p.c && m.v === p.v;
async function put(item, p) {
  const drawer = $('#stuff');
  if (!drawer.hidden && drawer.offsetWidth > innerWidth * 0.6 && !drawer.classList.contains('astab')) show('stuff', false);   // it would cover the result
  const list = item.ribbon ? marks.ribbons : marks.bookmarks;
  if (item.mark && !list.includes(item.mark)) return toast('That one just changed on another device. Try again.');
  if (item.mark && spot(item.mark, p)) return;
  if (!item.ribbon && marks.bookmarks.some(m => spot(m, p))) return toast(`${refOf(p)} is already bookmarked`);
  if (item.mark) { Object.assign(item.mark, p, { at: Date.now() }); saveMarks(); return toast(`Moved to ${refOf(p)}`); }
  if (!item.ribbon) { marks.bookmarks.push({ ...p, name: '', at: Date.now() }); saveMarks(); return toast(`Bookmarked ${refOf(p)}`); }
  const name = await ask(`Name for the ribbon at ${refOf(p)} (e.g. Daily reading):`, { input: `Ribbon ${marks.ribbons.length + 1}` });
  if (!name || !name.trim()) return;
  marks.ribbons.push({ ...p, name: name.trim(), color: item.color, at: Date.now() }); saveMarks();
}
const itemOf = (kind, mark) => kind === 'ribbon'
  ? { ribbon: true, mark, color: mark ? mark.color : RIBBON_COLORS[marks.ribbons.length % RIBBON_COLORS.length], name: mark ? `“${mark.name}”` : 'the new ribbon' }
  : { mark, color: BOOKMARK_COLOR, name: mark ? `the bookmark from ${refOf(mark)}` : 'the bookmark' };

// A handle in My Stuff: drag it, tap it, or press Enter on it (the verse you're reading).
export function grip(el, kind, mark) {
  let down = null;
  el.onpointerdown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    const mine = f => ev => { if (down && ev.pointerId === down.id) f(ev); };
    const move = mine(ev => { if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 7) { off(); begin(itemOf(kind, mark), ev); } });
    const up = mine(() => { off(); waitTap(itemOf(kind, mark)); });
    const no = mine(() => off());
    const off = () => { down = null; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', no);
  };
  el.onclick = e => { if (e.detail === 0) { const p = reading(); if (p) put(itemOf(kind, mark), p); } };
}

// ---- pointer events while something is being dragged, and grabbing a tab on the page
const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
let ate = 0, held = null;
addEventListener('pointerdown', e => {
  if (drag) return eat(e);                                  // a second finger or a resting palm
  if (pick) {
    if (bar.contains(e.target)) return;
    const s = scroller.getBoundingClientRect();
    if (e.clientX < s.left || e.clientX > s.right || e.clientY < s.top || e.clientY > s.bottom) return stop();
    eat(e); const item = pick; pick = null; begin(item, e, false); return;
  }
  const d = e.target.closest && e.target.closest('#scroll .bm');
  if (!d || !d._mark || document.body.classList.contains('viewonly') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  held = { id: e.pointerId, x: e.clientX, y: e.clientY, d, touch: e.pointerType === 'touch' };
  if (!held.touch) return eat(e);
  const h = held;                                           // a finger usually wants to scroll there: hold to pick the tab up
  h.t = setTimeout(() => {
    if (held !== h) return;
    held = null;
    scroller.dispatchEvent(new PointerEvent('pointercancel', { pointerId: h.id, pointerType: 'touch' }));   // ink.js lets go of the finger
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) {}
    begin(d._mark.ribbon ? itemOf('ribbon', d._mark.mark) : itemOf('bookmark', d._mark.mark), { pointerId: h.id, clientX: h.x, clientY: h.y });
  }, HOLD);
}, true);
addEventListener('pointermove', e => {
  if (held && e.pointerId === held.id) {
    const h = held; if (!h.touch) eat(e);
    if (Math.hypot(e.clientX - h.x, e.clientY - h.y) <= 7) return;
    clearTimeout(h.t); held = null;
    if (!h.touch) begin(h.d._mark.ribbon ? itemOf('ribbon', h.d._mark.mark) : itemOf('bookmark', h.d._mark.mark), e);
    return;
  }
  if (!drag || e.pointerId !== drag.id) return;
  eat(e);
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) drag.moved = true;
  drag.x = e.clientX; drag.y = e.clientY; aim();
}, true);
addEventListener('pointerup', e => {
  if (held && e.pointerId === held.id) { const h = held; clearTimeout(h.t); held = null; toast(h.d.title); if (!h.touch) eat(e); return; }
  if (!drag || e.pointerId !== drag.id) return;
  eat(e); ate = performance.now();
  drag.x = e.clientX; drag.y = e.clientY; aim();
  const { item, at } = drag; stop();
  if (at) put(item, at); else toast('Not placed: drop it on a verse');
}, true);
addEventListener('pointercancel', e => {
  if (held && e.pointerId === held.id) { clearTimeout(held.t); held = null; }
  if (drag && e.isTrusted && e.pointerId === drag.id) stop();
}, true);
addEventListener('click', e => { if (performance.now() - ate < 350 && e.detail) { ate = 0; eat(e); } }, true);      // the drop isn't also a click
addEventListener('keydown', e => { if (e.key === 'Escape' && (drag || pick)) { eat(e); stop(); } }, true);
