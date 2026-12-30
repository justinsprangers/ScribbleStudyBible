// Tabs: screens to flip between (as many as you like; the strip scrolls), each a place in the Bible (with its own notebook and Back/Forward),
// a sermon page shown full screen, or a full-screen view (VIEWS: Gospel parallels, side by side, Study, Reading, My Stuff). Kept on this device only (localStorage ib.tabs), never synced.
// The strip sits under the top bar and only shows with two or more tabs.
//   { id, k: 'b', b, c, v, y, nb, tr, back, fwd }   a place in the Bible (y = scroll offset inside the chapter)
//   { id, k: 's', s, y }                            a sermon page (s = its id, y = its scroll)
//   { id, k: 'v', p, v, y }                         a full-screen view (p = which, v = what it shows, y = its scrolls)
// Every tab also has st, its own Study panel: open or closed, Study tab and verse (study.js studyState).
// `cur` = the tab on screen; `bib` = the Bible tab whose pages are loaded. With another kind of tab on screen, the last
// Bible tab stays loaded underneath, so flipping between the two is instant.
import { $, st, esc, on, emit, show, refName, toast } from './core.js';
import { here, reading, place, goPlace, scrollToY, setStacks } from './viewer.js';
import { nbById, useNotebook, readReturn } from './notebooks.js';
import { trById } from './translations.js';
import { sermons, sermonsReady, sermonList, openSermon, newSermon, dropBlank, tabHook } from './sermons.js';
import { studyState, putStudy, studySettle } from './study.js';
import { openSynopsis, synopsisState, synopsisAt } from './parallels.js';
import { openCompare, compareState } from './compare.js';
import { openReading } from './reading.js';
import { openStuff } from './mystuff.js';
import { closeNote, parkNote, unparkNote, openNoteId } from './notes.js';

const cl = document.body.classList;
let tabs = [], cur = null, bib = null, working = false, ready = false, seq = 0;
const tab = id => tabs.find(t => t.id === id);
const newId = () => Date.now().toString(36) + (seq++);
const sermonOf = t => sermons.find(s => s.id === t.s);
const view = t => t && t.k === 'v' ? VIEWS[t.p] : null;
const onSermon = () => { const t = tab(cur); return !!t && t.k === 's'; };

// ---- full-screen views. get() = what it shows now (t = its name), put(v) shows it again, sc = what scrolls.
const VIEWS = {
  gp: { el: 'gpWide', name: 'Gospel parallels', get: synopsisState, sc: ['#gpWideBody', '#gwList'],
    put: v => { if (v.i === synopsisState().i && $('#gpWideBody .gpcol')) { show('gpWide'); $('#gpWide').classList.add('full'); } else return openSynopsis(v.i); } },
  cmp: { el: 'cmp', name: 'Side by side', get: () => JSON.parse(JSON.stringify(compareState())), sc: ['#cmpBody .cpane:first-child .ctext', '#cmpBody .cpane:last-child .ctext'],
    put: v => { if (JSON.stringify(v.p) === JSON.stringify(compareState().p) && $('#cmpBody .cv')) show('cmp'); else openCompare(v.p && v.p[0], v.p && v.p[1]); } },
  study: { el: 'study', name: 'Study', get: () => { const s = studyState(), b = $('#sttabs .on'); return { t: `${b ? b.textContent : 'Study'}${s.f ? ' · ' + refName(s.f.b, s.f.c) + ':' + s.f.v : ''}` }; }, sc: ['#studyBody'], put: () => { } },   // shown by applyStudy
  reading: { el: 'reading', name: 'Reading', get: () => ({}), sc: ['#rlistR'], put: openReading, one: true },
  stuff: { el: 'stuff', name: 'My Stuff', get: () => ({}), sc: ['#slist'], put: openStuff, one: true },
};
const fullPref = p => (localStorage.getItem('ib.full.' + p) ?? (p === 'reading' ? '1' : '0')) === '1';
let settled = null, entry = 0;                      // the view whose scroll is back in place; before that its scroll isn't recorded
const scrolls = V => V.sc.map(q => ($(q) || {}).scrollTop || 0);
function enterView(t) {
  settled = null; const mine = ++entry;
  const V = VIEWS[t.p], el = $('#' + V.el);
  cl.add('viewtab'); cl.remove('barhid');
  if (t.p !== 'study') { el.classList.add('astab'); if (V.one) el.classList.add('full'); }
  Promise.resolve(V.put(t.v || {})).then(() => {
    const back = () => { if (mine === entry) V.sc.forEach((q, i) => { const e = $(q); if (e && t.y && t.y[i]) e.scrollTop = t.y[i]; }); };
    requestAnimationFrame(async () => { if (t.p === 'study') await studyDrawn; back(); setTimeout(() => { back(); if (mine === entry) settled = t.id; }, 250); });      // again once text that loads has come in
  });
}
function leaveView(t) {
  const V = VIEWS[t.p], el = $('#' + V.el);
  if (document.fullscreenElement === el) document.exitFullscreen().catch(() => { });
  t.v = V.get(); if (!el.hidden && settled === t.id) t.y = scrolls(V);
  settled = null; entry++;
  show(V.el, false); el.classList.remove('astab'); cl.remove('viewtab');
  if (V.one) el.classList.toggle('full', fullPref(t.p));
}
// Leave whatever covers the Bible page.
function leave() {
  keepStudy();
  const t = tab(cur);
  if (onSermon()) leaveSermon(); else if (view(t)) leaveView(t);
}
// ---- each tab's own Study panel
let studyDrawn = null;                   // resolves when Study has drawn what the tab shows
let studyFor = null;                     // the tab whose Study is on screen
function keepStudy() { const t = tab(cur); if (t && studyFor === cur) t.st = { ...studyState(), ...(t.p === 'study' ? { o: true } : {}) }; }
function applyStudy() {
  const t = tab(cur); if (!ready || !t || studyFor === cur) return;
  studyFor = cur;
  const own = t.p === 'study';
  studyDrawn = putStudy({ ...(t.st || {}), o: own || !!(t.st && t.st.o) }, own);
}

function capture() {
  const t = tab(bib), p = t && place();
  if (p) Object.assign(t, p, { nb: st.nb, tr: st.nbTr, last: st.readOnly ? readReturn() : undefined });
}
function save() {
  if (!ready) return;
  if (!working) { capture(); keepStudy(); const t = tab(cur), V = view(t); if (V && !$('#' + V.el).hidden) { t.v = V.get(); if (settled === cur) t.y = scrolls(V); } }
  localStorage.setItem('ib.tabs', JSON.stringify({ tabs, cur, bib }));
}

// ---- showing a tab (one at a time: quick taps queue up)
let line = Promise.resolve();
const queue = fn => line = line.then(async () => {
  working = true;
  try { await fn(); } catch (e) { console.warn('Tabs', e); } finally { working = false; save(); draw(); }
});
export const select = id => queue(() => go(id));
async function go(id) {
  const t = tab(id); if (!t || id === cur) return;
  leave();
  if (t.k === 'v') { cur = id; enterView(t); return; }
  if (t.k === 's') { cur = id; if (!enterSermon(t)) { tabs = tabs.filter(x => x !== t); cur = bib; } return; }
  cur = id;
  if (bib !== id) { capture(); bib = id; draw(); await load(t); }
}
const load = async t => {
  await goPlace(t, () => { useNotebook(t.nb, t.tr, t.last); setStacks(t.back, t.fwd); });
  studySettle(t.st && t.st.p);
};
function enterSermon(t) {
  const s = sermonOf(t); if (!s) return false;
  cl.add('sermontab'); cl.remove('barhid');
  if (!unparkNote(s)) openSermon(s, { close: () => close(t.id), side: () => toSide(t.id) });
  const y = t.y || 0; requestAnimationFrame(() => requestAnimationFrame(() => { if (cur === t.id) $('#noteBody').scrollTop = y; }));
  return true;
}
function leaveSermon() {
  const t = tab(cur); if (t) t.y = $('#noteBody').scrollTop;
  parkNote(); cl.remove('sermontab');
}
// Something opened a passage (a link, search, Back, a notebook…) while another tab was up: show the Bible tab.
function toBible() { if (working || !ready || cur === bib) return; leave(); cur = bib; draw(); save(); }
on('beforeOpen', toBible);
on('notebook', () => { toBible(); if (!working) { save(); draw(); } });
// A view was closed by its own means (a link in it, its button in the bar): its tab stays, the Bible tab shows.
for (const V of Object.values(VIEWS)) new MutationObserver(() => { const v = view(tab(cur)); if (v === V && $('#' + V.el).hidden) toBible(); })
  .observe($('#' + V.el), { attributes: true, attributeFilter: ['hidden'] });
// The sermon on screen was closed from elsewhere (e.g. restoring a backup).
on('noteClosed', () => { if (working || !onSermon()) return; cl.remove('sermontab'); cur = bib; draw(); save(); });
// A sermon was deleted (here or on another device).
on('sermons', () => {
  if (!ready) return;
  const gone = tabs.filter(t => t.k === 's' && !sermonOf(t));
  if (gone.length) { tabs = tabs.filter(t => !gone.includes(t)); if (!tab(cur)) { cur = bib; cl.remove('sermontab'); } save(); }
  draw();
});

// ---- opening and closing tabs
export function addBible() {
  capture(); leave();
  const t = { ...tab(bib), id: newId(), back: [], fwd: [] };
  tabs.splice(tabs.findIndex(x => x.id === bib) + 1, 0, t);
  bib = cur = t.id; setStacks([], []);               // same place as before, already on screen
  draw(); save();
  $('#nav').click();                                  // and pick where to go
}
export function addSermon(s) {
  const has = tabs.find(t => t.k === 's' && t.s === s.id);
  if (has) return select(has.id);
  const t = { id: newId(), k: 's', s: s.id, y: 0 };
  tabs.push(t);
  return queue(async () => {
    if (openNoteId() === s.id) closeNote();           // it was in the side panel (now held by the tab, so a blank one is kept)
    await go(t.id);
  });
}
// A full-screen view in a tab. from: opened with its own "To tab" button, so it leaves the tab it was in.
export function addView(p, v, from) {
  const has = VIEWS[p].one && tabs.find(t => t.p === p);
  if (has) { show(p, false); return select(has.id); }
  const el = $('#' + VIEWS[p].el), t = { id: newId(), k: 'v', p, v: v || VIEWS[p].get() };
  if (from) t.y = scrolls(VIEWS[p]);
  if (p === 'study') t.st = { ...studyState(), ...(from ? {} : { f: reading() || studyState().f }), o: true, u: false };
  tabs.splice(tabs.findIndex(x => x.id === cur) + 1, 0, t);
  return queue(async () => {
    if (from && document.fullscreenElement === el) await document.exitFullscreen().catch(() => { });
    const was = tab(cur);
    if (from && p !== 'study') show(VIEWS[p].el, false);
    await go(t.id);
    if (from && p === 'study' && was && was.st) { was.st.o = was.st.u = false; localStorage.setItem('ib.stFull', '0'); }      // it moved: no longer beside the tab it came from
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.totab'); if (b) return addView(b.dataset.totab, null, true);
  // Reading / My Stuff buttons go to their tab when they have one.
  const r = e.target.closest('#readBtn, #stuffBtn'), t = r && tabs.find(x => x.p === (r.id === 'readBtn' ? 'reading' : 'stuff'));
  if (t) { e.stopPropagation(); e.preventDefault(); select(t.id === cur ? bib : t.id); }
}, true);
on('studyToSide', () => { const id = cur; queue(async () => {
  const t = tab(id); if (!t || t.p !== 'study') return;
  leave(); tabs = tabs.filter(x => x !== t); cur = bib;
  tab(bib).st = { ...t.st, o: true, u: false };
}); });
export const close = id => queue(async () => {
  const t = tab(id), i = tabs.indexOf(t);
  if (!t || (t.k === 'b' && tabs.filter(x => x.k === 'b').length < 2)) return;
  if (t.k === 'v') { if (cur === id) { leave(); cur = bib; } tabs.splice(i, 1); return; }
  if (cur === id) keepStudy();
  if (t.k === 's') {
    tabs.splice(i, 1);
    if (openNoteId() === t.s) closeNote(); else { const s = sermonOf(t); if (s) await dropBlank(s); }
    if (cur === id) { cl.remove('sermontab'); cur = bib; }
    return;
  }
  const near = tabs.slice(i + 1).find(x => x.k === 'b') || tabs.slice(0, i).reverse().find(x => x.k === 'b');
  tabs.splice(i, 1);
  if (cur === id) cur = near.id;
  if (bib === id) { bib = near.id; draw(); await load(near); }
});
const toSide = id => queue(async () => {
  const t = tab(id), s = t && sermonOf(t); if (!s) return;
  tabs = tabs.filter(x => x !== t);
  cl.remove('sermontab'); cur = bib;
  openSermon(s);
});
tabHook.has = id => tabs.some(t => t.k === 's' && t.s === id);
tabHook.show = s => { const t = tabs.find(x => x.k === 's' && x.s === s.id); if (t) select(t.id); return !!t; };
tabHook.add = addSermon;

// ---- the strip
const strip = document.createElement('div');
strip.id = 'tabs'; strip.hidden = true; strip.setAttribute('role', 'tablist'); strip.setAttribute('aria-label', 'Tabs');
$('#bar').append(strip);
const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2ZM12 6v14"/></svg>';
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/></svg>';
const GRID = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></svg>';
function nameOf(t) {
  if (t.k === 'v') { const V = VIEWS[t.p], v = t.id === cur && !working && !$('#' + V.el).hidden ? V.get() : t.v; return [v && v.t || V.name, v && v.t ? V.name : '']; }
  if (t.k === 's') { const s = sermonOf(t); return [s && s.title.trim() ? s.title.trim() : 'New sermon', '']; }
  const live = t.id === bib && !working, nb = live ? st.nb : t.nb, tr = trById(live ? st.nbTr : (nbById(nb) || t).tr);
  return [live ? refName(st.b, st.c) : refName(t.b, t.c), tr ? tr.name : ''];
}
let drawn = '';
let shownTab = '', drag = null, press = null;
function draw() {
  applyStudy();
  const many = tabs.length > 1, oneB = tabs.filter(t => t.k === 'b').length < 2;
  const html = !many ? '' : tabs.map(t => {
    const [n, sub] = nameOf(t), sel = t.id === cur;
    return `<div class="tab${sel ? ' on' : ''}"><button role="tab" aria-selected="${sel}" data-t="${t.id}" title="${esc(n)}${sub ? ' · ' + esc(sub) : ''}">${t.k === 's' ? MIC : t.k === 'v' ? GRID : BOOK}<b>${esc(n)}</b>${sub && t.k === 'b' ? `<small>${esc(sub)}</small>` : ''}</button>${
      t.k === 'b' && oneB ? '' : `<button class="tabx" data-x="${t.id}" title="Close this tab" aria-label="Close ${esc(n)}">✕</button>`}</div>`;
  }).join('') + '<button id="tabAdd" title="New tab" aria-label="New tab">＋</button>';
  if (html === drawn) return;
  if (drag) return;                      // redrawn when the tab is dropped
  drawn = html; const x = strip.scrollLeft; strip.innerHTML = html;
  if (strip.hidden === many) { strip.hidden = !many; cl.toggle('hastabs', many); emit('barsize'); dispatchEvent(new Event('resize')); }
  // keep the strip where it was, and the open tab in view when it changes
  strip.scrollLeft = x;
  const key = cur + ' ' + tabs.length;
  if (key !== shownTab) { shownTab = key; reveal(); }
}
function reveal() {
  const on = strip.querySelector('.tab.on');
  strip.classList.toggle('fits', strip.scrollWidth <= strip.clientWidth + 1);      // nothing to scroll: a finger can drag at once (below)
  if (on && !strip.hidden) {
    const s = strip.getBoundingClientRect(), r = on.getBoundingClientRect(), right = s.right - 52;      // 52: the ＋ stays on top of the right end
    if (r.left < s.left + 8) strip.scrollLeft += r.left - s.left - 8; else if (r.right > right) strip.scrollLeft += r.right - right;
  }
}
addEventListener('resize', () => requestAnimationFrame(reveal));
strip.addEventListener('wheel', e => { if (!e.deltaX && e.deltaY) { strip.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
// ---- drag a tab to move it. When all tabs fit it moves at once; when the strip scrolls, a finger or pen holds
// for a moment first (a quick swipe scrolls), a mouse never has to.
// drag = {el, id, pid, x (pointer), grab (pointer - tab's left)}; press = held down, not moving yet
let dropped = 0;
const scrolls1 = () => strip.scrollWidth > strip.clientWidth + 1;
function dragStart() {
  const { el, x, id, pid } = press; press = null; if (!el.isConnected) return;
  drag = { el, id: el.querySelector('[data-t]').dataset.t, x, pid, grab: id };
  try { strip.setPointerCapture(pid); } catch (e) { }
  el.classList.add('drag'); strip.classList.add('dragging');
  if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) { }
  dragMove();
}
function dragMove() {
  const { el, grab } = drag, s = strip.getBoundingClientRect(), all = [...strip.querySelectorAll('.tab')];
  const w = el.offsetWidth, left = Math.max(s.left, Math.min(drag.x - grab, s.right - w));
  const mid = left + w / 2;
  // Natural places (without the dragged tab's own shift): put it before the first tab whose middle is past its middle.
  el.style.transform = '';
  const others = all.filter(t => t !== el), i = all.indexOf(el);
  let to = others.findIndex((t, k) => { const r = t.getBoundingClientRect(), m = r.left + r.width / 2; return k < i ? left < m : left + w < m; });
  if (to < 0) to = others.length;
  if (to !== i) strip.insertBefore(el, others[to] || $('#tabAdd'));
  el.style.transform = `translateX(${left - el.getBoundingClientRect().left}px)`;
  // At either end of a full strip, scroll it along.
  clearTimeout(drag.t);
  const by = drag.x > s.right - 60 ? 12 : drag.x < s.left + 30 ? -12 : 0;
  if (by && scrolls1()) drag.t = setTimeout(() => { if (!drag) return; const was = strip.scrollLeft; strip.scrollLeft += by; if (strip.scrollLeft !== was) dragMove(); }, 16);
}
function dragEnd() {
  clearTimeout(press && press.t); press = null;
  if (!drag) return;
  clearTimeout(drag.t);
  const order = [...strip.querySelectorAll('.tab [data-t]')].map(b => b.dataset.t), at = t => { const i = order.indexOf(t.id); return i < 0 ? 99999 : i; };
  tabs = tabs.slice().sort((a, b) => at(a) - at(b));
  strip.classList.remove('dragging'); drag = null; dropped = Date.now();
  drawn = ''; draw(); save();
}
strip.addEventListener('pointerdown', e => {
  const el = e.target.closest('.tab'); if (!el || e.button || press || drag || e.target.closest('.tabx')) return;
  const fits = !scrolls1();
  press = { el, pid: e.pointerId, x: e.clientX, x0: e.clientX, y0: e.clientY, id: e.clientX - el.getBoundingClientRect().left, free: fits || e.pointerType === 'mouse' };
  if (!press.free) press.t = setTimeout(() => { if (press) dragStart(); }, 350);
});
strip.addEventListener('pointermove', e => {
  if (drag && e.pointerId === drag.pid) { drag.x = e.clientX; return dragMove(); }
  if (!press || e.pointerId !== press.pid) return;
  const far = Math.abs(e.clientX - press.x0); press.x = e.clientX;
  if (press.free) { if (far > 8) dragStart(); }
  else if (Math.hypot(far, e.clientY - press.y0) > 10) { clearTimeout(press.t); press = null; }      // a swipe: the strip scrolls
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if ((drag || press || {}).pid === e.pointerId) dragEnd(); });
strip.addEventListener('touchmove', e => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });      // held, then dragged: don't scroll
strip.addEventListener('contextmenu', e => { if (e.pointerType !== 'mouse' || drag) e.preventDefault(); });
strip.addEventListener('dragstart', e => e.preventDefault());
strip.addEventListener('click', e => { if (Date.now() - dropped < 300) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);      // the drop isn't a tap
strip.onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.x) close(b.dataset.x); else if (b.dataset.t) select(b.dataset.t); else openMenu(b);
};
strip.addEventListener('auxclick', e => { const b = e.target.closest('.tab [data-t]'); if (b && e.button === 1) { e.preventDefault(); close(b.dataset.t); } });

// ---- "New tab" menu
const menu = document.createElement('div');
menu.id = 'tabMenu'; menu.className = 'popmenu'; menu.hidden = true; menu.setAttribute('role', 'menu');
document.body.append(menu);
function openMenu(by) {
  if (!menu.hidden) { menu.hidden = true; return; }
  const recent = sermonList('').map(x => x.s).filter(s => !tabHook.has(s.id)).slice(0, 5);
  menu.innerHTML = `<p class="fine">New tab</p><button role="menuitem" data-n="b">${BOOK}Bible passage…</button><button role="menuitem" data-n="s">${MIC}New sermon</button><p class="fine tmh">Full-screen views</p><div class="tmcols">${Object.entries(VIEWS).filter(([p, V]) => !V.one || !tabs.some(t => t.p === p)).map(([p, V]) => `<button role="menuitem" data-v="${p}">${GRID}${V.name}</button>`).join('')}</div>` +
    (recent.length ? `<p class="fine tmh">Open a sermon</p>${recent.map(s => `<button role="menuitem" data-s="${esc(s.id)}">${MIC}<span>${esc(s.title || 'Untitled')}${s.date ? ` <small>${esc(s.date)}</small>` : ''}</span></button>`).join('')}` : '');
  const at = by.offsetParent ? by : $('#moreBtn'), r = at.getBoundingClientRect();
  menu.hidden = false;
  menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
}
menu.onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  menu.hidden = true;
  if (b.dataset.n === 'b') addBible();
  else if (b.dataset.n === 's') newSermon(addSermon);
  else if (b.dataset.v) newView(b.dataset.v);
  else { const s = sermons.find(x => x.id === b.dataset.s); if (s) addSermon(s); }
};
async function newView(p) {
  const h = reading() || { b: st.b, c: st.c, v: 1 };
  if (p === 'gp') addView(p, { i: await synopsisAt(h.b, h.c, h.v).catch(() => 0) });
  else if (p === 'cmp') addView(p, { p: [{ b: h.b, c: h.c, v: h.v }] });
  else addView(p);
}
document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#tabAdd, #tabBtn')) menu.hidden = true; });
$('#tabBtn').onclick = e => openMenu(e.currentTarget);
// Alt+1 … Alt+8, and Alt+9 for the last tab
addEventListener('keydown', e => { if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key) && tabs.length > 1) { const t = e.key === '9' ? tabs[tabs.length - 1] : tabs[e.key - 1]; if (t) { e.preventDefault(); select(t.id); } } });

let saveT = 0;
const soon = () => { clearTimeout(saveT); saveT = setTimeout(save, 400); };
on('chapter', () => { if (!working) { draw(); soon(); } });
on('back', () => { if (!working) soon(); });
on('sermonTitle', draw);
on('viewChange', () => { if (!working && ready && view(tab(cur))) { draw(); soon(); } });
on('studyOpen', soon); on('studyDock', () => { if (!working) soon(); });
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// After the first chapter is up (main.js). The Bible tab that was open last takes whatever start-up opened;
// planned = start-up went to today's reading, so stay on the Bible even if another tab was up.
// Returns true when the tab has set its Study panel (else main.js decides).
export async function startTabs(planned) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem('ib.tabs')); } catch (e) { }
  tabs = (s && Array.isArray(s.tabs) ? s.tabs : []).filter(t => t && t.id && (t.k === 's' ? t.s : t.k === 'v' ? VIEWS[t.p] : t.k === 'b' && t.b >= 0 && t.c >= 0));
  if (!tabs.some(t => t.k === 'b')) tabs.unshift({ id: newId(), k: 'b', back: [], fwd: [] });
  const first = tabs.find(t => s && t.id === s.bib && t.k === 'b') || tabs.find(t => t.k === 'b');
  bib = cur = first.id;
  setStacks(first.back, first.fwd);
  if (!planned && first.b === st.b && first.c === st.c) await scrollToY(first);   // the exact spot, not just the chapter
  await sermonsReady;
  tabs = tabs.filter(t => t.k !== 's' || sermonOf(t));
  if (tabs.length < 2) delete first.st;                // one tab: Study starts the way it always has
  const own = !!first.st, there = s && s.cur !== cur && !planned && tab(s.cur);
  ready = true;
  if (!own) studyFor = cur;
  draw(); studySettle(first.st && first.st.p); save();
  if (there && there.k !== 'b') { await select(there.id); return true; }
  return own;
}
