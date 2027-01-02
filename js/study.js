// Study panel (beside the page, like Olive Tree's Resource Guide). It follows the verse you're reading;
// tapping a verse number on the page focuses that verse. Tabs:
//   Parallel   the chapter in any translations you pick (translations.js: BSB, BLB, KJV, WEB, YLT, NIV, ...)
//   Words      the verse's Hebrew/Greek, a tapped word's parsing and meaning, and every place it's used (words.js)
//   Commentary  19 public-domain commentaries, each with a short background (commentary.js)
//   Gospels    the same event in Matthew, Mark, Luke and John (parallels.js)
//   Cross-refs OpenBible.info cross-references for the focus verse (texts/xref/), most votes first
import { $, B, st, esc, on, emit, refName, show, marginHidden } from './core.js';
import { open, reading, scroller, pageFor, slide, slideTo } from './viewer.js';
import { showNotes, wireRefs } from './footnotes.js';
import { linkNote, connects, covers, isRefNote } from './noterefs.js';
import { verseText } from './search.js';
import { translations, shownTranslations, isHidden, chapterVerses, loadBook, textAttrs } from './translations.js';
import { viaHtml, keptNote } from './apibible.js';
import { renderVerseWords, rowForTap } from './words.js';
import { renderCommentary, commFocus } from './commentary.js';
import { renderGospels, setSynopsisNav } from './parallels.js';
import { openCompare } from './compare.js';
import { groupRefs, letteredHtml, drawLetters, clearLetters } from './xletters.js';
import { renderTagBar } from './tags.js';
import { renderDict, dictVerse, setDictEntry } from './dict.js';

const panel = $('#study'), body = $('#studyBody');
let tab = localStorage.getItem('ib.stTab') || 'par';
const savedTrs = () => { try { return JSON.parse(localStorage.getItem('ib.trs')) || ['bsb', 'kjv']; } catch (e) { return ['bsb', 'kjv']; } };
let trs = savedTrs();                     // your Parallel picks, without any hidden in Settings
let focus = null;                        // {b, c, v}
let shown = null;                        // "b.c.tab.trs" of what's rendered
let pinned = null;                       // scrollTop when a verse was tapped (stops following until you scroll away)
let xr = null;                            // cross-references on screen: {b, c, v, text, groups, list}
let comm = localStorage.getItem('ib.comm') || 'matthew-henry', gpAlt = 0;
let wordSel = null;                      // selected word (row in BSB order) in the Words tab

const bsbVerse = (b, c, v) => verseText(b, c + 1, v);

// ---- open / close / dock
const isOpen = () => !panel.hidden;
export function openStudy(t) {
  if (t) setTab(t, false);
  show('study'); $('#studyBtn').classList.add('on');
  localStorage.removeItem('ib.stShut');
  emit('studyOpen');
  if (localStorage.getItem('ib.stFull') === '1' && !panel.classList.contains('full') && $('#note').hidden) setFull(true);
  dock();
  if (!focus) focus = reading();
  render(true);
}
// Computer mode opens Study at start-up (main.js) unless you closed it last time (ib.stShut).
function closeStudy() { localStorage.setItem('ib.stShut', '1'); show('study', false); $('#studyBtn').classList.remove('on'); dock(); }
// The panel never covers the page: on wide screens it sits beside it; when there isn't room for both side
// by side (portrait tablet, phone) it takes the bottom part of the screen and the page shrinks above it.
// Settings "Study panel" (ib.stDock): auto (by width), right or bottom; the header button swaps right/bottom.
const dockPref = () => localStorage.getItem('ib.stDock') || 'auto';
const inTab = () => panel.classList.contains('astab');      // Study filling a tab of its own (tabs.js)
// Opening, closing or moving the panel never scrolls the page up or down (user's rule, v135).
function dock() {
  pageLetters();
  const pref = dockPref(), wide = pref === 'right' ? innerWidth >= 600 : pref === 'auto' && innerWidth >= 1000;
  const side = isOpen() && !inTab() && wide, bottom = isOpen() && !inTab() && !side, cl = document.body.classList;
  $('#stDock').innerHTML = side ? '⬓<span>Bottom</span>' : '◨<span>Side</span>';
  $('#stDock').title = side ? 'Move the panel to the bottom' : 'Move the panel to the right side';
  if (side === cl.contains('docked') && bottom === cl.contains('docked-bottom')) return;
  const wider = scroller.scrollWidth > scroller.clientWidth + slide.room + 2;      // already zoomed in: leave the sideways spot alone too
  cl.toggle('docked', side); cl.toggle('docked-bottom', bottom);
  emit('studyDock'); emit('resized');
  requestAnimationFrame(() => {
    // Beside the page, the page keeps its size and scrolls sideways: line up the Bible text (not the margin).
    if (side && !wider) slideTo(st.side === 'right' || marginHidden() ? 0 : Math.max(0, 420 * st.k - 8));
  });
}
// Is the focused verse's number in view?
function focusInView() {
  const p = pageFor(focus.b, focus.c), sup = p && p.el.querySelector(`sup[data-v="${focus.v}"]`);
  if (!sup) return false;
  const r = sup.getBoundingClientRect(), s = scroller.getBoundingClientRect();
  return r.bottom > s.top && r.top < s.bottom;
}
addEventListener('resize', dock);
// A sermon or sticky note opened: it shares the space with Study. Full-screen Study would hide it, so that steps
// back to the side (still full next time); on a phone there's only room for one, so Study closes.
on('noteOpen', () => {
  if (!isOpen()) return;
  if (panel.classList.contains('full') && !inTab()) { const keep = localStorage.getItem('ib.stFull'); setFull(false); localStorage.setItem('ib.stFull', keep); }
  if (document.body.classList.contains('simple')) { show('study', false); $('#studyBtn').classList.remove('on'); dock(); }
});
on('openDict', k => { setDictEntry(k); openStudy('dict'); });   // from Search → Mine
const setDock = v => { localStorage.setItem('ib.stDock', v); $('#stDockSel').value = v; dock(); };
$('#stDock').onclick = () => setDock(document.body.classList.contains('docked') ? 'bottom' : 'right');
$('#stDockSel').value = dockPref();
$('#stDockSel').onchange = e => setDock(e.target.value);
$('#studyBtn').onclick = () => {
  if (isOpen()) return closeStudy();
  if (focus && (pinned == null || !focusInView())) { focus = null; pinned = null; }   // you've moved on since it was closed: start where you are
  openStudy();
};
$('#stCopy').onclick = () => { if (focus) import('./copy.js').then(m => m.openCopy(focus)); };
$('#studyClose').onclick = closeStudy;

// ---- full screen (any tab): the panel covers the whole screen, like the Gospel synopsis. Remembered for next time.
function setFull(f) {
  panel.classList.toggle('full', f);
  $('#stFull').innerHTML = f ? '✕<span>Exit full</span>' : '⛶<span>Full</span>';
  $('#stFull').title = f ? 'Back to the panel beside the page' : 'Full screen (any tab)';
  localStorage.setItem('ib.stFull', f ? '1' : '0');
  try {
    if (f && !document.fullscreenElement && panel.requestFullscreen) panel.requestFullscreen().catch(() => { });
    if (!f && document.fullscreenElement === panel) document.exitFullscreen().catch(() => { });
  } catch (e) { }
}
$('#stFull').onclick = () => inTab() ? emit('studyToSide') : setFull(!panel.classList.contains('full'));
// ⇆ side by side: the verse you're on at the left; the right keeps whatever it showed last time.
$('#stCmp').onclick = () => { if (panel.classList.contains('full') && !inTab()) setFull(false); openCompare({ ...(focus || reading()) }); };
// Leaving the browser's full screen (Esc, back gesture) leaves the full view too; closing the panel exits both.
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && panel.classList.contains('full') && !inTab()) setFull(false); });
new MutationObserver(() => {
  if (panel.hidden && panel.classList.contains('full')) {
    panel.classList.remove('full'); $('#stFull').innerHTML = '⛶<span>Full</span>';
    if (document.fullscreenElement === panel) document.exitFullscreen().catch(() => { });
  }
}).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
// Text size in full screen (scales the whole tab: interlinear, definitions, commentary).
const stz = () => +(localStorage.getItem('ib.stz') || 1.15);
const setZ = v => { v = Math.round(Math.min(2, Math.max(0.8, v)) * 100) / 100; localStorage.setItem('ib.stz', v); $('#studyBody').style.setProperty('--stz', v); };
$('#stSmaller').onclick = () => setZ(stz() - 0.1);
$('#stBigger').onclick = () => setZ(stz() + 0.1);
setZ(stz());
// ---- tabs (tabs.js): each tab keeps its own Study: open or closed (o), which Study tab (t), the verse (f), and
// whether that verse was tapped (p: stays until you scroll away), full screen (u).
export const studyState = () => ({ o: isOpen(), t: tab, f: focus, p: pinned != null, u: panel.classList.contains('full') && !inTab() });
export function putStudy(s, own) {
  if (s.t && s.t !== tab) setTab(s.t, false);
  const full = own || !!(s.u && s.o);
  panel.classList.toggle('astab', !!own); panel.classList.toggle('full', full);
  $('#stFull').innerHTML = own ? '◨<span>To side</span>' : full ? '✕<span>Exit full</span>' : '⛶<span>Full</span>';
  $('#stFull').title = own ? 'Show Study beside the Bible instead of in its own tab' : full ? 'Back to the panel beside the page' : 'Full screen (any tab)';
  show('study', s.o); $('#studyBtn').classList.toggle('on', s.o);
  pinned = null;
  if (s.f) { if (!focus || focus.b !== s.f.b || focus.c !== s.f.c || focus.v !== s.f.v) { wordSel = null; gpAlt = 0; } focus = s.f; }
  dock();
  return s.o ? render(false) : null;
}
// After the tab's chapter is loaded.
export function studySettle(tapped) {
  if (!focus || !pageFor(focus.b, focus.c)) setFocus(reading());
  else if (tapped) pinned = scroller.scrollTop;
}
// The toolbar's NIV button opens Parallel with the NIV turned on.

function setTab(t, draw = true) {
  tab = t; localStorage.setItem('ib.stTab', t);
  document.querySelectorAll('#sttabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  pageLetters();
  if (draw) render(true);
}
document.querySelectorAll('#sttabs [data-tab]').forEach(b => b.onclick = () => setTab(b.dataset.tab));
setTab(tab, false);
let hidKey = '';
on('marks', () => {                        // translations hidden or shown again in Settings
  const k = translations().filter(t => isHidden(t.id)).map(t => t.id).join();
  if (k === hidKey) return;
  hidKey = k; trs = savedTrs().filter(id => !isHidden(id));
  if (tab === 'par') render(true);
});
function setTrs(list) { trs = translations().map(t => t.id).filter(id => list.includes(id)); localStorage.setItem('ib.trs', JSON.stringify(trs)); }

// ---- following the reader
function setFocus(f, opts = {}) {
  if (!f) return;
  const same = focus && focus.b === f.b && focus.c === f.c && focus.v === f.v;
  if (!focus || focus.v !== f.v || focus.c !== f.c || focus.b !== f.b) { wordSel = null; gpAlt = 0; }
  focus = f;
  $('#stRef').textContent = `${refName(f.b, f.c)}:${f.v}`;
  if (!isOpen()) return;
  if (same && !opts.force) return;
  render(false);
}
let srq = 0;
scroller.addEventListener('scroll', () => {
  if (!isOpen() || inTab() || srq) return;            // in its own tab Study keeps its verse
  srq = setTimeout(() => {
    srq = 0;
    if (inTab()) return;
    if (pinned != null && Math.abs(scroller.scrollTop - pinned) < scroller.clientHeight) return;
    pinned = null;
    setFocus(reading());
  }, 200);
});
// Tapping a verse number on the page.
// A number with a dot shows its footnote on the page first; the card has a button for Study.
on('verseTap', f => { if (!f.study && showNotes(f, isOpen()) && !isOpen()) return; f = { b: f.b, c: f.c, v: f.v }; pinned = scroller.scrollTop; if (!isOpen()) { focus = f; openStudy(); } else setFocus(f, { force: true }); });
$('#stPrev').onclick = () => stepVerse(-1);
$('#stNext').onclick = () => stepVerse(1);
function stepVerse(d) {
  if (!focus) return;
  const n = Object.keys(verseCount(focus.b, focus.c)).length;
  pinned = scroller.scrollTop;
  setFocus({ ...focus, v: Math.min(Math.max(1, focus.v + d), n) });
}
// Tapping a passage in a footnote: Cross-refs opens for the note's verse with that passage on top. The page stays put.
let tapped = null;                       // {b, c, v, r: 'b.c.v', from: Bible id}
on('noteRef', f => {
  pinned = scroller.scrollTop; tapped = f; focus = { b: f.b, c: f.c, v: f.v };
  setTab('xref', false);
  if (!isOpen()) openStudy(); else render(true);
});
const counts = new Map();
function verseCount(b, c) {          // {v: true} for verses in the BSB chapter
  const k = b + '.' + c;
  if (!counts.has(k)) { const o = {}; for (const m of B[b].ch[c].map(x => x[1]).join('').matchAll(/data-v="(\d+)"/g)) o[m[1]] = true; counts.set(k, o); }
  return counts.get(k);
}

// ---- rendering
async function render(force) {
  if (!focus) focus = reading();
  if (!focus) return;
  $('#stRef').textContent = `${refName(focus.b, focus.c)}:${focus.v}`;
  renderTagBar($('#stTags'), focus);
  if (inTab()) emit('viewChange');
  const key = tab === 'dict' ? 'dict' : `${focus.b}.${focus.c}.${tab}.${trs.join(',')}${tab === 'xref' ? '.' + focus.v : tab === 'words' ? '.' + focus.v + '.' + wordSel + '.' + st.nbTr : tab === 'comm' ? '.' + comm : tab === 'gp' ? '.' + focus.v + '.' + gpAlt + '.' + st.nbTr + '.' + localStorage.getItem('ib.gpTr') + localStorage.getItem('ib.gpHl') : ''}`;
  if (force || key !== shown) {
    shown = key;
    const late = () => shown !== key && (render(true), true);   // finished after you moved on, and drew over what's up now
    if (tab === 'par') await renderParallel(key);
    else if (tab === 'words') { await renderWords(key); if (late()) return; }
    else if (tab === 'comm') { await renderCommentary(body, focus, comm, links); if (late()) return; commFocus(body, focus.v, true); return; }
    else if (tab === 'gp') { await renderGospels(body, focus, gpAlt, links); if (late()) return; body.scrollTop = 0; return; }
    else if (tab === 'dict') { await renderDict(body, focus, links); late(); return; }
    else await renderXref(key);
  }
  if (tab === 'par') markFocus();
  if (tab === 'comm') commFocus(body, focus.v, true);
  if (tab === 'dict') dictVerse(body, focus, links);       // the entry you're reading stays; the verse chips follow
}

const links = {
  go: (b, c, v) => { pinned = null; if (innerWidth < 1000) closeStudy(); open(b, c, v); },
  pick: id => { comm = id; localStorage.setItem('ib.comm', id); render(true); },
  alt: j => { gpAlt = j; render(true); },
  redraw: () => render(true),
};
setSynopsisNav(links.go);
// "Word study" from a Greek word in the synopsis: open the Words tab on that word.
on('wordStudy', f => {
  pinned = scroller.scrollTop;
  focus = { b: f.b, c: f.c, v: f.v }; wordSel = f.row;
  setTab('words', false);
  if (!isOpen()) openStudy(); else render(true);
});
on('notebook', () => { if (isOpen() && (tab === 'gp' || tab === 'xref' || tab === 'words')) render(true); });

async function renderWords(key) {
  try {
    await renderVerseWords(body, focus, wordSel, {
      select: i => { wordSel = i; render(); },
      reload: () => { wordSel = null; render(true); },   // Hebrew <-> LXX switch
      redo: async () => { const y = body.scrollTop; await render(true); body.scrollTop = y; },   // another Bible picked: same word, same place
      go: (b, c, v) => { pinned = null; open(b, c, v); },
    });
  } catch (e) { body.innerHTML = `<p class="fine">Couldn't load the word data (each book downloads the first time you open it).</p>`; }
  body.scrollTop = 0;
}
// A word tapped on the page (words.js wordAtPoint): show it in the Words tab.
on('wordTap', async f => {
  pinned = scroller.scrollTop;
  let sel = null;
  try { sel = await rowForTap(st.nbTr, f); } catch (e) { }
  focus = { b: f.b, c: f.c, v: f.v }; wordSel = sel;
  if (tab !== 'words') setTab('words', false);
  if (!isOpen()) openStudy(); else render(true);
});

// A Bible's own footnotes for a chapter, every passage in them linked: {v: [html]}. Notes that only point to other
// passages show in Cross-refs; the ones about wording or manuscripts show in Parallel.
async function notesOf(id, b, c) {
  const n = id === 'bsb' ? await loadBook('fn', b).then(f => f[c] || {}).catch(() => ({})) : (await chapterVerses(id, b, c)).notes || {}, out = {};
  for (const v of Object.keys(n)) out[v] = n[v].map(h => linkNote(h, { b, c }));
  return out;
}
async function renderParallel(key) {
  const { b, c } = focus;
  // One row of chips (the ones you picked first) unless expanded with "More" (ib.parMore).
  const more = localStorage.getItem('ib.parMore') === '1', all = shownTranslations();
  const list = more ? all : [...all.filter(t => trs.includes(t.id)), ...all.filter(t => !trs.includes(t.id))];
  const chips = list.map(t => `<button class="trchip${trs.includes(t.id) ? ' on' : ''}" data-tr="${t.id}" title="${t.full}">${t.name}</button>`).join('');
  body.innerHTML = `<div class="trbar">${chips}<button class="trchip trmore" title="${more ? 'Show one row of translations' : 'Show every translation'}">${more ? 'Less ▴' : 'More ▾'}</button></div><div class="par"><p class="fine">Loading…</p></div>`;
  const bar = body.querySelector('.trbar'), tog = bar.querySelector('.trmore');
  tog.onclick = () => { localStorage.setItem('ib.parMore', more ? '0' : '1'); render(true); };
  if (!more) {   // hide chips past the first row, keeping room on it for the toggle
    tog.textContent = '+99 more ▾';   // widest label while measuring
    const cs = [...bar.querySelectorAll('.trchip:not(.trmore)')], top = cs.length ? cs[0].offsetTop : 0;
    cs.filter(el => el.offsetTop > top).forEach(el => el.hidden = true);
    for (let i = cs.length - 1; i > 0 && tog.offsetTop > top; i--) cs[i].hidden = true;
    const n = cs.filter(el => el.hidden).length;
    if (!n) tog.hidden = true; else tog.textContent = `+${n} more ▾`;
  }
  body.querySelectorAll('[data-tr]').forEach(el => el.onclick = () => {
    const id = el.dataset.tr;
    setTrs(trs.includes(id) ? trs.filter(x => x !== id) : [...trs, id]);
    render(true);
  });
  if (!trs.length) { body.querySelector('.par').innerHTML = '<p class="fine">Pick one or more translations above.</p>'; return; }
  const data = {}, own = {}, notes = [];
  await Promise.all(trs.map(async id => {
    const t = translations().find(x => x.id === id);
    if (!t) return;
    try {
      const r = await chapterVerses(id, b, c);
      data[id] = r.verses; own[id] = await notesOf(id, b, c);
      if (r.notice) notes.push(`<p class="fine">${r.notice}</p>`);
      if (r.copyright) notes.push(`<p class="fine">${esc(t.name)}: ${esc(r.copyright)} ${viaHtml(r.src || t.src)} ${keptNote(r)}</p>`);
    } catch (e) {
      notes.push(`<p class="fine">${t.src === 'local' ? `Couldn't load the ${t.name} (each book downloads the first time you open it).` : esc(e.message)}</p>`);
    }
  }));
  if (shown !== key || !body.querySelector('.par')) return;                     // moved on while loading
  const vs = Object.keys(verseCount(b, c)).map(Number);
  const get = (id, v) => (data[id] || {})[v] || '';
  const one = trs.length === 1;
  body.querySelector('.par').innerHTML = `<h3>${refName(b, c)}</h3>` + vs.map(v => `<div class="pv${one ? ' one' : ''}" data-v="${v}"><button class="pvn" data-v="${v}" title="Focus this verse">${refName(b, c)}:${v}</button>` +
    trs.map((id, j) => { const t = get(id, v); return t ? `<div class="pl" ${textAttrs(id, b)}>${one ? '' : `<span class="trl trc${j % 4}">${(translations().find(x => x.id === id) || {}).name || id}</span>`}<span class="pt">${t}</span></div>` : ''; }).join('') +
    trs.flatMap(id => ((own[id] || {})[v] || []).filter(h => !isRefNote(h)).map(h => `<div class="pfn" data-from="${id}"><span class="trl">${esc((translations().find(x => x.id === id) || {}).name || id)} note</span><span class="pt">${h}</span></div>`)).join('') + '</div>').join('') + notes.join('');
  wireRefs(body, a => ({ b, c, v: +a.closest('.pv').dataset.v }), a => a.closest('.pfn').dataset.from);
  body.querySelectorAll('.pvn').forEach(el => el.onclick = async () => {
    const v = +el.dataset.v;
    setFocus({ b, c, v });
    await open(b, c, v, { noHistory: true });         // bring the page to that verse too
    pinned = scroller.scrollTop;
  });
}
function markFocus() {
  const par = body.querySelector('.par'); if (!par) return;
  par.querySelectorAll('.pv.on').forEach(e => e.classList.remove('on'));
  const el = par.querySelector(`.pv[data-v="${focus.v}"]`);
  if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest' }); if (el.offsetTop - body.scrollTop > body.clientHeight * 0.6 || el.offsetTop < body.scrollTop) body.scrollTop = el.offsetTop - 60; }
}

// "44.5.8" / "61.4.9-61.4.10" -> {b, c, v, b2, c2, v2}
function parseTarget(t) {
  const [a, z] = t.split('-'), [b, c, v] = a.split('.').map(Number);
  const r = { b, c, v };                                     // v 0 = the whole chapter
  if (z) { const [b2, c2, v2] = z.split('.').map(Number); Object.assign(r, { b2, c2, v2 }); }
  return r;
}
function targetLabel(r) {
  let s = `${B[r.b].name} ${r.c}` + (r.v ? ':' + r.v : '');
  if (r.b2 != null) s += r.b2 !== r.b ? `–${B[r.b2].name} ${r.c2}:${r.v2}` : r.c2 !== r.c ? `–${r.c2}:${r.v2}` : r.v2 !== r.v ? `–${r.v2}` : '';
  return s;
}
function targetText(r) {
  if (!r.v) r = { b: r.b, c: r.c, v: 1, b2: r.b, c2: r.c, v2: 99 };
  const last = r.b2 == null || r.b2 !== r.b || r.c2 !== r.c ? r.v : r.v2, out = [];
  for (let v = r.v; v <= Math.min(last, r.v + 2); v++) { const t = verseText(r.b, r.c, v); if (t) out.push((last > r.v ? `<sup>${v}</sup>` : '') + esc(t)); }
  return out.join(' ') + (last > r.v + 2 || (r.b2 != null && r.c2 !== r.c) ? ' …' : '');
}

// The letters over the page: only while Cross-refs is open beside it, on the verse it shows.
function pageLetters() {
  if (!xr || !isOpen() || inTab() || tab !== 'xref' || !focus || focus.b !== xr.b || focus.c !== xr.c || focus.v !== xr.v) return clearLetters();
  drawLetters(pageFor(xr.b, xr.c), xr.v, xr.text, xr.groups);
}
on('chapter', () => { if (xr && tab === 'xref') setTimeout(pageLetters, 300); });
on('theme', () => { if (xr && tab === 'xref') setTimeout(pageLetters, 600); });      // pages are drawn anew

const XR_SHOW = 6;                       // references shown per phrase before "more"
function xrRow(i, from, hit) {
  const r = parseTarget(xr.list[i][0]);
  return `<div class="xrrow${hit === true ? ' fromnote' : ''}"><div class="xrh"><button class="xr xrref" data-i="${i}">${targetLabel(r)}${typeof from === 'string' ? ` <small>${esc(from)}</small>` : ''}</button><button class="mini xrcmp" data-i="${i}" title="Show side by side with ${refName(xr.b, xr.c)}:${xr.v}">⇆ Compare</button></div><button class="xr xrbody" data-i="${i}">${targetText(r)}</button></div>`;
}
async function renderXref(key) {
  const { b, c, v } = focus;
  clearLetters(); body.innerHTML = '<p class="fine">Loading…</p>';
  let list, parts = null;
  const pp = loadBook('xrefp', b).catch(() => null);      // the phrases; without them it's one plain list
  try { list = ((await loadBook('xref', b))[c] || {})[v] || []; }
  catch (e) { body.innerHTML = '<p class="fine">Couldn\'t load cross-references (they download the first time you open each book).</p>'; return; }
  const all = await pp; parts = all && (all[c] || {})[v];
  if (shown !== key) return;
  // Passages from the footnotes of the Bible on the page and the ones picked in Parallel (and the one just tapped).
  const page = pageFor(b, c), ids = [...new Set([page ? page.tr : st.nbTr, ...trs])].filter(Boolean), fromNotes = new Map();
  if (tapped && (tapped.b !== b || tapped.c !== c || tapped.v !== v)) tapped = null;
  const got = Promise.all(ids.map(id => notesOf(id, b, c).then(n => n[v] || []).catch(() => [])));
  const collect = ls => ls.forEach((l, i) => l.forEach(h => connects(h).forEach(r => fromNotes.set(r, (fromNotes.get(r) || new Set()).add(ids[i])))));
  const quick = await Promise.race([got, new Promise(ok => setTimeout(ok, 1500))]);
  if (shown !== key) return;
  if (quick) collect(quick);
  let hit = tapped && [...fromNotes.keys()].find(r => covers(r, tapped.r));      // already listed? else it goes on top
  if (tapped && !hit) { const rest = [...fromNotes]; fromNotes.clear(); fromNotes.set(hit = tapped.r, new Set([tapped.from])); rest.forEach(([r, by]) => fromNotes.set(r, by)); }
  if (!quick) got.then(ls => { if (shown === key && ls.some(l => l.some(h => connects(h).length))) render(true); });      // a slow connection: added when they arrive
  const main = list.length, text = bsbVerse(b, c, v) || '', groups = groupRefs(parts, list, text), many = groups.some(g => g.l);
  xr = { b, c, v, text, groups, list: [...list, ...[...fromNotes.keys()].map(r => [r])] };
  const trName = id => (translations().find(t => t.id === id) || {}).name || id;
  const noteSec = fromNotes.size ? `<section class="xrg xrnotes"><h4><span>From the footnotes</span></h4>` + [...fromNotes].map(([r, by], i) => xrRow(main + i, [...by].map(trName).join(', '), r === hit)).join('') + '</section>' + (list.length && !many ? '<h4 class="xrh4">Cross-references</h4>' : '') : '';
  const show = many ? XR_SHOW : 25;
  body.innerHTML = `<p class="vtext-focus"><b>${refName(b, c)}:${v}</b> ${letteredHtml(text, groups)}</p>` + noteSec +
    (list.length ? groups.map((g, n) => `<section class="xrg" data-g="${g.l}">` +
      (many ? `<h4>${g.l ? `<b class="xlb">${g.l}</b><span>${esc(g.phrase)}</span>` : '<span>More for this verse</span>'}</h4>` : '') +
      g.refs.slice(0, show).map(xrRow).join('') +
      (g.refs.length > show ? `<button class="add xrmore" data-n="${n}">Show ${g.refs.length - show} more${g.l ? ` for <b>${g.l}</b>` : ''}</button>` : '') + '</section>').join('')
      : '<p class="fine">No cross-references for this verse.</p>') +
    `<p class="fine">Cross-references from OpenBible.info (CC BY), most helpful first by reader votes.${many ? ' Letters show the words they go with, from the <i>Treasury of Scripture Knowledge</i>.' : ''} Tap one to go there; ← Back comes back.</p>`;
  body.scrollTop = 0;
  pageLetters();
}
// One listener for the whole list (it also covers rows added by "Show more").
body.addEventListener('click', e => {
  if (tab !== 'xref' || !xr) return;
  const t = e.target.closest('.xl, .xr, .xrcmp, .xrmore'); if (!t) return;
  const { b, c, v } = xr;
  if (t.matches('.xl')) {
    const g = body.querySelector(`.xrg[data-g="${t.dataset.xl}"]`); if (!g) return;
    body.scrollTop += g.getBoundingClientRect().top - body.getBoundingClientRect().top - 4;
    g.classList.remove('flash'); void g.offsetWidth; g.classList.add('flash');
  } else if (t.matches('.xrmore')) {
    const g = xr.groups[+t.dataset.n], n = t.parentElement.querySelectorAll('.xrrow').length;
    t.insertAdjacentHTML('beforebegin', g.refs.slice(n).map(xrRow).join('')); t.remove();
  } else {
    const r = parseTarget(xr.list[+t.dataset.i][0]);
    if (t.matches('.xrcmp')) {
      const same = r.b2 == null || (r.b2 === r.b && r.c2 === r.c);
      return openCompare({ b, c, v, v2: v }, { b: r.b, c: r.c - 1, v: r.v || 1, v2: same && r.v2 ? r.v2 : r.v || 1 });
    }
    if (innerWidth < 1000) closeStudy();
    open(r.b, r.c - 1, r.v || 1);
  }
});
on('translations', () => { if (isOpen() && tab === 'par') render(true); });

on('tags', () => { if (isOpen() && focus) renderTagBar($('#stTags'), focus); });
