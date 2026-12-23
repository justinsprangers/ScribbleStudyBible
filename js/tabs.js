// Tabs: up to 4 screens to flip between, each a place in the Bible (with its own notebook and Back/Forward) or
// a sermon page shown full screen. Kept on this device only (localStorage ib.tabs), never synced.
// The strip sits under the top bar and only shows with two or more tabs.
//   { id, k: 'b', b, c, v, y, nb, tr, back, fwd }   a place in the Bible (y = scroll offset inside the chapter)
//   { id, k: 's', s, y }                            a sermon page (s = its id, y = its scroll)
// `cur` = the tab on screen; `bib` = the Bible tab whose pages are loaded. With a sermon tab on screen, the last
// Bible tab stays loaded underneath, so flipping between the two is instant.
import { $, st, esc, on, emit, refName, toast } from './core.js';
import { place, goPlace, scrollToY, setStacks } from './viewer.js';
import { nbById, useNotebook, readReturn } from './notebooks.js';
import { trById } from './translations.js';
import { sermons, sermonsReady, sermonList, openSermon, newSermon, dropBlank, tabHook } from './sermons.js';
import { closeNote, parkNote, unparkNote, openNoteId } from './notes.js';

const MAX = 4, cl = document.body.classList;
let tabs = [], cur = null, bib = null, working = false, ready = false, seq = 0;
const tab = id => tabs.find(t => t.id === id);
const newId = () => Date.now().toString(36) + (seq++);
const sermonOf = t => sermons.find(s => s.id === t.s);
const onSermon = () => { const t = tab(cur); return !!t && t.k === 's'; };
const full = () => { if (tabs.length < MAX) return false; toast(`That's the most tabs (${MAX}). Close one first.`); return true; };

function capture() {
  const t = tab(bib), p = t && place();
  if (p) Object.assign(t, p, { nb: st.nb, tr: st.nbTr, last: st.readOnly ? readReturn() : undefined });
}
function save() {
  if (!ready) return;
  if (!working) capture();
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
  if (onSermon()) leaveSermon();
  if (t.k === 's') { cur = id; if (!enterSermon(t)) { tabs = tabs.filter(x => x !== t); cur = bib; } return; }
  cur = id;
  if (bib !== id) { capture(); bib = id; draw(); await load(t); }
}
const load = t => goPlace(t, () => { useNotebook(t.nb, t.tr, t.last); setStacks(t.back, t.fwd); });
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
// Something opened a passage (a link, search, Back, a notebook…) while a sermon tab was up: show the Bible tab.
function toBible() { if (working || !onSermon()) return; leaveSermon(); cur = bib; save(); draw(); }
on('beforeOpen', toBible);
on('notebook', () => { toBible(); if (!working) { save(); draw(); } });
// The sermon on screen was closed from elsewhere (e.g. restoring a backup).
on('noteClosed', () => { if (working || !onSermon()) return; cl.remove('sermontab'); cur = bib; save(); draw(); });
// A sermon was deleted (here or on another device).
on('sermons', () => {
  if (!ready) return;
  const gone = tabs.filter(t => t.k === 's' && !sermonOf(t));
  if (gone.length) { tabs = tabs.filter(t => !gone.includes(t)); if (!tab(cur)) { cur = bib; cl.remove('sermontab'); } save(); }
  draw();
});

// ---- opening and closing tabs
export function addBible() {
  if (full()) return;
  capture();
  const t = { ...tab(bib), id: newId(), back: [], fwd: [] };
  if (onSermon()) leaveSermon();
  tabs.splice(tabs.findIndex(x => x.id === bib) + 1, 0, t);
  bib = cur = t.id; setStacks([], []);               // same place as before, already on screen
  save(); draw();
  $('#nav').click();                                  // and pick where to go
}
export function addSermon(s) {
  const has = tabs.find(t => t.k === 's' && t.s === s.id);
  if (has) return select(has.id);
  if (full()) return;
  const t = { id: newId(), k: 's', s: s.id, y: 0 };
  tabs.push(t);
  return queue(async () => {
    if (openNoteId() === s.id) closeNote();           // it was in the side panel (now held by the tab, so a blank one is kept)
    await go(t.id);
  });
}
export const close = id => queue(async () => {
  const t = tab(id), i = tabs.indexOf(t);
  if (!t || (t.k === 'b' && tabs.filter(x => x.k === 'b').length < 2)) return;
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
function nameOf(t) {
  if (t.k === 's') { const s = sermonOf(t); return [s && s.title.trim() ? s.title.trim() : 'New sermon', '']; }
  const live = t.id === bib && !working, nb = live ? st.nb : t.nb, tr = trById(live ? st.nbTr : (nbById(nb) || t).tr);
  return [live ? refName(st.b, st.c) : refName(t.b, t.c), tr ? tr.name : ''];
}
let drawn = '';
function draw() {
  const many = tabs.length > 1, oneB = tabs.filter(t => t.k === 'b').length < 2;
  const html = !many ? '' : tabs.map(t => {
    const [n, sub] = nameOf(t), sel = t.id === cur;
    return `<div class="tab${sel ? ' on' : ''}"><button role="tab" aria-selected="${sel}" data-t="${t.id}" title="${esc(n)}${sub ? ' · ' + esc(sub) : ''}">${t.k === 's' ? MIC : BOOK}<b>${esc(n)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>${
      t.k === 'b' && oneB ? '' : `<button class="tabx" data-x="${t.id}" title="Close this tab" aria-label="Close ${esc(n)}">✕</button>`}</div>`;
  }).join('') + (tabs.length < MAX ? '<button id="tabAdd" title="New tab" aria-label="New tab">＋</button>' : '');
  if (html === drawn) return;
  drawn = html; strip.innerHTML = html;
  if (strip.hidden === many) { strip.hidden = !many; cl.toggle('hastabs', many); emit('barsize'); dispatchEvent(new Event('resize')); }
}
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
  if (full()) return;
  const recent = sermonList('').map(x => x.s).filter(s => !tabHook.has(s.id)).slice(0, 5);
  menu.innerHTML = `<p class="fine">New tab</p><button role="menuitem" data-n="b">${BOOK}Bible passage…</button><button role="menuitem" data-n="s">${MIC}New sermon</button>` +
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
  else { const s = sermons.find(x => x.id === b.dataset.s); if (s) addSermon(s); }
};
document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#tabAdd, #tabBtn')) menu.hidden = true; });
$('#tabBtn').onclick = e => openMenu(e.currentTarget);
// Alt+1 … Alt+4
addEventListener('keydown', e => { if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-4]$/.test(e.key) && tabs[e.key - 1] && tabs.length > 1) { e.preventDefault(); select(tabs[e.key - 1].id); } });

let saveT = 0;
const soon = () => { clearTimeout(saveT); saveT = setTimeout(save, 400); };
on('chapter', () => { if (!working) { draw(); soon(); } });
on('back', () => { if (!working) soon(); });
on('sermonTitle', draw);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// After the first chapter is up (main.js). The Bible tab that was open last takes whatever start-up opened;
// planned = start-up went to today's reading, so stay on the Bible even if a sermon tab was up.
export async function startTabs(planned) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem('ib.tabs')); } catch (e) { }
  tabs = (s && Array.isArray(s.tabs) ? s.tabs : []).filter(t => t && t.id && (t.k === 's' ? t.s : t.k === 'b' && t.b >= 0 && t.c >= 0)).slice(0, MAX);
  if (!tabs.some(t => t.k === 'b')) tabs.unshift({ id: newId(), k: 'b', back: [], fwd: [] });
  const first = tabs.find(t => s && t.id === s.bib && t.k === 'b') || tabs.find(t => t.k === 'b');
  bib = cur = first.id;
  setStacks(first.back, first.fwd);
  if (!planned && first.b === st.b && first.c === st.c) await scrollToY(first);   // the exact spot, not just the chapter
  await sermonsReady;
  tabs = tabs.filter(t => t.k === 'b' || sermonOf(t));
  ready = true; save(); draw();
  if (!planned && s && s.cur !== cur && (tab(s.cur) || {}).k === 's') await select(s.cur);
}
