// My Stuff drawer: Bookmarks (+ ribbons), Notes (every verse you marked, text box and sticky note, in
// every notebook; search typed text, the text of marked verses, or color names), and History (chapters you read). Also the toolbar's Back button.
import { $, B, st, on, esc, show, refName, toast, ask, f1, PEN_COLORS, HL_COLORS, inkColor, closesOnGo } from './core.js';
import { strokeD } from './geometry.js';
import { verseText } from './search.js';
import { allRecords, getMeta, writeHooks } from './store.js';
import { marks, saveMarks, loadMarks, RIBBON_COLORS, BOOKMARK_COLOR } from './marks.js';
import { open, here, back, forward, backTo, forwardTo, pageFor, saveAll } from './viewer.js';
import { openNote } from './notes.js';
import { notebooks, nbById, switchTo } from './notebooks.js';
import { trById, translations, loadBook, chapterVerses, LIVE_SRC } from './translations.js';
import { viaHtml } from './apibible.js';
import { sermonList, openItem, newSermon, passageLabels, importSermons } from './sermons.js';
import { trashList, restore, emptyTrash } from './trash.js';
import { collect as collectTags } from './tags.js';
import { sermons, openSermon } from './sermons.js';

const bookIndex = Object.fromEntries(B.map((b, i) => [b.code, i]));
const refOf = m => `${refName(m.b, m.c)}${m.v ? ':' + m.v : ''}`;
const order = (a, b) => a.b - b.b || a.c - b.c || (a.v || 0) - (b.v || 0);
let tab = localStorage.getItem('ib.stab') || 'marks';
const list = $('#slist');

function go(b, c, v) {
  if (closesOnGo('stuff')) show('stuff', false);
  return open(b, c, v);
}

// ---- Back / Forward buttons (their tooltips say where they lead)
const backBtn = $('#backBtn'), fwdBtn = $('#fwdBtn');
const syncBack = () => {
  const b = backTo(), f = forwardTo();
  backBtn.disabled = !b; fwdBtn.disabled = !f;
  backBtn.title = b ? `Back to ${refOf(b)} (Alt+←)` : 'Back to where you were before a jump (Alt+←)';
  fwdBtn.title = f ? `Forward to ${refOf(f)} (Alt+→)` : 'Forward again after going Back (Alt+→)';
};
on('back', syncBack); syncBack();
backBtn.onclick = back; fwdBtn.onclick = forward;

// ---- History: a chapter counts once you stay on it for a few seconds
let histT;
const hist = () => { try { return JSON.parse(localStorage.getItem('ib.hist') || '[]'); } catch (e) { return []; } };
on('chapter', p => {
  clearTimeout(histT);
  histT = setTimeout(() => {
    const h = hist().filter(x => !(x.b === p.b && x.c === p.c));
    h.unshift({ b: p.b, c: p.c, at: Date.now() });
    localStorage.setItem('ib.hist', JSON.stringify(h.slice(0, 100)));
    if (tab === 'hist' && !$('#stuff').hidden) render();
  }, 3000);
});

// ---- drawer
export const openStuff = () => { show('stuff'); recs = null; render(); };      // tabs.js
$('#stuffBtn').onclick = () => { const on = $('#stuff').hidden; show('stuff', on); if (on) { recs = null; render(); } };
document.querySelectorAll('#stabs [data-st]').forEach(b => b.onclick = () => { tab = b.dataset.st; localStorage.setItem('ib.stab', tab); recs = null; render(); });
on('marks', () => { if (!$('#stuff').hidden && tab === 'marks') render(); });
on('sermons', () => { if (!$('#stuff').hidden && tab === 'sermons') render(); });
on('trash', () => { if (!$('#stuff').hidden && tab === 'trash') render(); });
on('tags', () => { if (!$('#stuff').hidden && tab === 'tags') render(); });
let sq; $('#sfilter').oninput = () => { clearTimeout(sq); shown = 40; sq = setTimeout(render, 200); };

function render() {
  document.querySelectorAll('#stabs [data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === tab));
  $('#sfilter').hidden = tab !== 'notes' && tab !== 'sermons';
  $('#sfilter').placeholder = tab === 'sermons' ? 'Search sermons: title, speaker, passage, words' : 'Search notes, marked verses, color names';
  if (tab === 'marks') renderMarks();
  else if (tab === 'notes') renderNotes();
  else if (tab === 'sermons') renderSermons();
  else if (tab === 'trash') renderTrash();
  else if (tab === 'tags') renderTags();
  else renderHistory();
}

function renderMarks() {
  const h = here();
  const ribbons = marks.ribbons.map((r, i) => `<div class="srow"><span class="dot" style="background:${r.color}"></span>
      <button class="sgo" data-r="${i}"><b>${esc(r.name)}</b> <span class="fine">${refOf(r)}</span></button>
      <button class="mini" data-move="${i}" title="Move this ribbon to where you are">Move here</button>
      <button class="mini" data-rdel="${i}" title="Remove ribbon">✕</button></div>`).join('');
  const bms = marks.bookmarks.slice().sort(order);
  const bmRows = bms.map(m => { const i = marks.bookmarks.indexOf(m); return `<div class="srow"><span class="dot" style="background:${BOOKMARK_COLOR}"></span>
      <button class="sgo" data-bm="${i}"><b>${refOf(m)}</b> ${m.name ? esc(m.name) : ''}</button>
      <button class="mini" data-ren="${i}" title="Name it">✎ Name</button>
      <button class="mini" data-bdel="${i}" title="Remove bookmark">✕</button></div>`; }).join('');
  list.innerHTML = `<h4>Ribbons <span class="fine">reading places you move along (e.g. daily reading)</span></h4>${ribbons || '<p class="fine">None yet.</p>'}
    <button class="add" id="addRibbon">+ New ribbon at ${h ? refOf(h) : 'this place'}</button>
    <h4>Bookmarks</h4>
    <button class="add" id="addBm">+ Bookmark ${h ? refOf(h) : 'this place'}</button>
    ${bmRows || '<p class="fine">None yet. Bookmarks show as a brown tab on the page\'s edge.</p>'}`;
  $('#addBm').onclick = () => {
    const p = here(); if (!p) return;
    if (marks.bookmarks.some(m => m.b === p.b && m.c === p.c && m.v === p.v)) return toast('Already bookmarked');
    marks.bookmarks.push({ ...p, name: '', at: Date.now() }); saveMarks(); toast(`Bookmarked ${refOf(p)}`);
  };
  $('#addRibbon').onclick = async () => {
    const p = here(); if (!p) return;
    const name = await ask('Ribbon name (e.g. Daily reading):', { input: `Ribbon ${marks.ribbons.length + 1}` });
    if (!name) return;
    marks.ribbons.push({ ...p, name: name.trim(), color: RIBBON_COLORS[marks.ribbons.length % RIBBON_COLORS.length], at: Date.now() });
    saveMarks();
  };
  list.querySelectorAll('[data-r]').forEach(el => el.onclick = () => { const r = marks.ribbons[+el.dataset.r]; go(r.b, r.c, r.v); });
  list.querySelectorAll('[data-move]').forEach(el => el.onclick = () => {
    const p = here(); if (!p) return; Object.assign(marks.ribbons[+el.dataset.move], p, { at: Date.now() }); saveMarks(); toast(`Moved to ${refOf(p)}`);
  });
  list.querySelectorAll('[data-rdel]').forEach(el => el.onclick = async () => {
    const r = marks.ribbons[+el.dataset.rdel];
    if (await ask(`Remove the ribbon "${r.name}"?`)) { marks.ribbons.splice(+el.dataset.rdel, 1); saveMarks(); }
  });
  list.querySelectorAll('[data-bm]').forEach(el => el.onclick = () => { const m = marks.bookmarks[+el.dataset.bm]; go(m.b, m.c, m.v); });
  list.querySelectorAll('[data-ren]').forEach(el => el.onclick = async () => {
    const m = marks.bookmarks[+el.dataset.ren], name = await ask(`Name for ${refOf(m)}:`, { input: m.name || '' });
    if (name !== null) { m.name = name.trim(); saveMarks(); }
  });
  list.querySelectorAll('[data-bdel]').forEach(el => el.onclick = () => { marks.bookmarks.splice(+el.dataset.bdel, 1); saveMarks(); });
}

// ---- Notes: everything you've added, verse by verse. Ink can't be read as words, so a marked verse
// is found by its own text (search "faith" -> verses you marked that say faith) or by its color's name.
let colorFilter = null, namingColors = false;
// Kinds to list (ib.stuffKinds, all on by default): highlights, pen marks on the text (underlines, circles),
// margin writing (and handwriting pictures), text boxes, sticky notes.
const KINDS = [['write', '✎ Writing'], ['note', '▤ Sticky notes'], ['text', 'T Text boxes'], ['mark', '⎁ Underlines'], ['hl', '▬ Highlights']];
const kindsOn = () => { try { const k = JSON.parse(localStorage.getItem('ib.stuffKinds')); if (Array.isArray(k) && k.length) return new Set(k); } catch (e) { } return new Set(KINDS.map(k => k[0])); };
const inMargin = s => (s.z || ((s.bb[0] + s.bb[2]) / 2 < 340 ? 'm' : 't')) === 'm';
const strokeKind = s => s.t === 'hl' ? 'hl' : s.z === 'x' || inMargin(s) ? 'write' : 'mark';   // x = writing space below the chapter
const colorName = c => marks.colors[c] || '';
// Color chips: one per color meaning, not per tool. A pen color and its highlighter partner (same palette
// row) or any colors sharing a name are one chip; pen vs highlighter is the kind filter's job.
function groupKey(c) {
  let i = PEN_COLORS.indexOf(c); if (i < 0) i = HL_COLORS.indexOf(c);
  const pair = i >= 0 ? [PEN_COLORS[i], HL_COLORS[i]].filter(Boolean) : [c];
  const name = pair.map(colorName).find(Boolean) || colorName(c);
  return name ? 'n:' + name.toLowerCase() : 'c:' + pair[0];
}
function colorGroups(used) {
  const groups = new Map(), keyOf = new Map();
  const add = (cs, pen, hl) => {
    const name = cs.map(colorName).find(Boolean) || '';
    const k = name ? 'n:' + name.toLowerCase() : 'c:' + cs[0];
    const g = groups.get(k) || (groups.set(k, { k, name, cs: new Set(), pen, hl }), groups.get(k));
    for (const c of cs) { g.cs.add(c); if (!keyOf.has(c)) keyOf.set(c, k); }
    g.pen = g.pen || pen; g.hl = g.hl || hl;
  };
  PEN_COLORS.forEach((c, i) => add([c, HL_COLORS[i]].filter(Boolean), c, HL_COLORS[i]));
  HL_COLORS.slice(PEN_COLORS.length).forEach(c => add([c], null, c));
  for (const c of used) if (!keyOf.has(c)) add([c], c, null);
  return [...groups.values()].map(g => ({ ...g, used: [...g.cs].some(c => used.has(c)) }));
}

// A small picture of a verse's ink (in page units, scaled down).
function thumb(strokes) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const s of strokes) {
    const pad = s.t === 'hl' ? s.w / 2 : s.w;
    x0 = Math.min(x0, s.bb[0] - pad); y0 = Math.min(y0, s.bb[1] - pad); x1 = Math.max(x1, s.bb[2] + pad); y1 = Math.max(y1, s.bb[3] + pad);
  }
  const w = Math.max(x1 - x0, 20), h = Math.max(y1 - y0, 20), k = Math.min(0.6, 240 / w, 90 / h);
  const paths = strokes.map(s => s.t === 'hl'
    ? `<path d="${strokeD(s)}" fill="none" stroke="${inkColor(s.c, true)}" stroke-width="${s.w}" stroke-linecap="${s.f ? 'butt' : 'square'}" stroke-linejoin="round" opacity=".55"/>`
    : `<path d="${strokeD(s)}" fill="${inkColor(s.c)}"/>`).join('');
  return `<svg class="ithumb" viewBox="${f1(x0)} ${f1(y0)} ${f1(w)} ${f1(h)}" width="${Math.round(w * k)}" height="${Math.round(h * k)}">${paths}</svg>`;
}

// Verse text beside your notes: each notebook's own translation by default ('auto'), or one of your
// notebooks' translations picked in the list. Live translations (NIV, ...) are never stored, so a
// notebook in one shows the BSB.
const stored = id => { const t = translations().find(x => x.id === id); return !!t && !LIVE_SRC.includes(t.src); };
const textOf = tr => stored(tr) ? tr : 'bsb';
const pickTr = () => { const p = localStorage.getItem('ib.stuffTr') || 'auto'; return p === 'auto' || notebooks.some(n => n.tr === p) ? p : 'auto'; };
const trFor = nb => { const p = pickTr(); return textOf(p === 'auto' ? nb.tr : p); };
const strip = h => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
let trBooks = new Map();   // 'tr:b' -> book
// A verse with only the words you marked colored in (s.q from page.js: [v, words, firstIndex, lastIndex]).
// Returns null when that can't be shown exactly (strokes not measured yet, or the list shows another
// translation than the one you marked), and the caller colors the whole verse as before.
function markedVerse(text, v, onText, sameTr, hl) {
  if (!sameTr || onText.some(s => !s.q || s.q.some(x => x.length < 4))) return null;
  const parts = String(text).split(/([^\s\u2014]+)/), words = parts.filter((_, i) => i % 2);
  const bg = new Array(words.length).fill(null), ul = new Array(words.length).fill(null);
  for (const s of onText) for (const [vv, w, i0, i1] of s.q) {
    if (vv !== v) continue;
    let a = i0, z = i1;
    if (words.slice(a, z + 1).join(' ') !== w) {   // text and page split words differently: find the run by its words
      const ws = w.split(' '); a = -1;
      for (let k = 0; k + ws.length <= words.length; k++) if (ws.every((x, j) => words[k + j] === x)) { a = k; break; }
      if (a < 0) continue; z = a + ws.length - 1;
    }
    for (let k = a; k <= z; k++) (s.t === 'hl' ? bg : ul)[k] = s.c;
  }
  const style = k => [bg[k] ? `background:${inkColor(bg[k], true)}` : '', ul[k] ? `text-decoration:underline ${inkColor(ul[k])} 2px` : ''].filter(Boolean).join(';');
  let html = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2) { const k = (i - 1) / 2, st = style(k); html += st ? `<span class="mk" style="${st}">${hl(parts[i])}</span>` : hl(parts[i]); }
    else {   // the space between two marked words takes the mark too, so a run reads as one stroke
      const k = i / 2 - 1, st = k >= 0 && k + 1 < words.length && style(k) && style(k) === style(k + 1) ? style(k) : '';
      html += st ? `<span class="mk" style="${st}">${esc(parts[i])}</span>` : esc(parts[i]);
    }
  }
  return html;
}
const vtext = (tr, b, c, v) => tr === 'bsb' ? verseText(b, c + 1, v) : strip(((trBooks.get(tr + ':' + b) || [])[c] || [])[v - 1] || '');

// The records are read once per opening of the drawer (or after a change), not on every filter tap.
let recs = null;
writeHooks.push(() => { recs = null; });
// Live translations (NIV, ...) are fetched for the chapters on screen, like the Parallel tab: kept in memory
// while the drawer is open (cleared with the records), never stored.
const liveText = new Map();   // 'tr.b.c' -> Promise<{verses: {v: plain}, copyright, src}>
const plainV = h => { const d = document.createElement('div'); d.innerHTML = h; d.querySelectorAll('sup').forEach(x => x.remove()); return d.textContent.replace(/\s+/g, ' ').trim(); };
function liveChapter(tr, b, c) {
  const k = `${tr}.${b}.${c}`;
  if (!liveText.has(k)) liveText.set(k, chapterVerses(tr, b, c).then(r => ({ ...r, verses: Object.fromEntries(Object.entries(r.verses).map(([v, h]) => [v, plainV(h)])) })).catch(e => { liveText.delete(k); throw e; }));
  return liveText.get(k);
}
let renderSeq = 0;
on('synced', () => { recs = null; });
const nbPick = () => { const p = localStorage.getItem('ib.stuffNb') || ''; return notebooks.some(n => n.id === p) ? p : ''; };
let shown = 40;   // chapters listed before "Show more"
async function renderNotes() {
  const my = ++renderSeq;
  if (!recs) { await saveAll(); recs = await allRecords(); liveText.clear(); }
  const all = recs, onlyNb = nbPick();
  const need = new Set();
  for (const [key, r] of Object.entries(all)) {
    if (key[0] === '_' || !((r.strokes || []).length || (r.imgs || []).length)) continue;
    const slash = key.indexOf('/'), nb = nbById(slash < 0 ? 'main' : key.slice(0, slash)), b = bookIndex[key.slice(slash + 1).split('.')[0]];
    if (nb && b != null && trFor(nb) !== 'bsb') need.add(trFor(nb) + ':' + b);
  }
  const failed = new Set();
  await Promise.all([...need].filter(k => !trBooks.has(k)).map(async k => { const [tr, b] = k.split(':'); try { trBooks.set(k, await loadBook(tr, +b)); } catch (e) { failed.add(tr); } }));
  if (failed.size) toast(`Couldn't load ${[...failed].map(id => trById(id).name).join(', ')} (needs internet once per book); showing what's here`);
  const q = $('#sfilter').value.trim().toLowerCase(), kinds = kindsOn();
  const rows = [], used = new Set();
  const nameHit = cs => q && [...cs].some(c => colorName(c).toLowerCase().includes(q));
  for (const [key, r] of Object.entries(all)) {
    if (key[0] === '_') continue;
    const slash = key.indexOf('/'), nbId = slash < 0 ? 'main' : key.slice(0, slash);
    const [code, ch] = key.slice(slash + 1).split('.'), b = bookIndex[code];
    const nb = nbById(nbId);
    if (b == null || !nb || (onlyNb && nbId !== onlyNb)) continue;
    const c = +ch - 1, name = refName(b, c), nbName = `${trById(nb.tr).name} · ${nb.name}`, tr = trFor(nb);
    // ink as passages: marks on the text that share a verse stay together (a highlight running from v16
    // into v17 is one entry, v16–17); margin writing joins the passage it sits beside.
    const spans = [];
    for (const s of r.strokes || []) {
      if (!kinds.has(strokeKind(s))) continue;
      // the verses the stroke covers (older strokes not re-saved since: just their anchor verse)
      const [v1, v2] = s.vs || [s.a ? +s.a.v : 0, s.a ? +s.a.v : 0];
      spans.push({ s, v1, v2: Math.min(v2, v1 + 40) });
      used.add(s.c);
    }
    spans.sort((x, y) => x.v1 - y.v1 || x.v2 - y.v2);
    const groups = [];
    for (const x of spans.filter(x => !inMargin(x.s))) {
      const g = groups[groups.length - 1];
      if (g && x.v1 <= g.v2) { g.strokes.push(x.s); g.v2 = Math.max(g.v2, x.v2); } else groups.push({ v: x.v1, v2: x.v2, strokes: [x.s] });
    }
    for (const x of spans.filter(x => inMargin(x.s))) {
      const g = groups.find(g => g.v <= x.v1 && x.v1 <= g.v2) || (groups.push({ v: x.v1, v2: x.v1, strokes: [] }), groups[groups.length - 1]);
      g.strokes.push(x.s);
    }
    const items = [
      ...groups.map(g => {
        const vs = []; for (let v = g.v; v <= g.v2; v++) if (v) vs.push([v, vtext(tr, b, c, v) || '']);
        return { kind: 'ink', v: g.v, v2: g.v2, vs, strokes: g.strokes, sameTr: tr === nb.tr, colors: new Set(g.strokes.map(s => s.c)), text: vs.map(x => x[1]).join(' ') };
      }),
      ...(kinds.has('write') ? r.imgs || [] : []).filter(im => im.ink).map(im => ({ kind: 'img', v: im.a ? +im.a.v : 0, id: im.id, text: (im.a && vtext(tr, b, c, +im.a.v)) || '', colors: new Set() })),
      ...(kinds.has('text') ? r.texts || [] : []).map(t => { used.add(t.c); return { kind: 'text', v: t.a ? +t.a.v : 0, text: t.t, colors: new Set([t.c]) }; }),
      ...(kinds.has('note') ? r.notes || [] : []).map(n => ({ kind: 'note', v: n.a ? +n.a.v : 0, text: n.t || (n.s.length ? '(handwritten)' : ''), id: n.id, colors: new Set() })),
    ].sort((x, y) => x.v - y.v || (x.kind === 'ink' ? -1 : 1));
    const nameMatch = q && name.toLowerCase().includes(q);
    const hits = items.filter(i => (!colorFilter || [...i.colors].some(c => groupKey(c) === colorFilter)) &&
      (!q || nameMatch || i.text.toLowerCase().includes(q) || nameHit(i.colors)));
    if (!hits.length) continue;
    rows.push({ nbId, nbName, nbOrder: notebooks.indexOf(nb), b, c, name, items, hits, tr: nb.tr, live: tr !== nb.tr && !stored(nb.tr) });
  }
  rows.sort((x, y) => x.nbOrder - y.nbOrder || order(x, y));
  // A notebook in a live translation: its highlights were measured on that text, so show that text (fetched
  // now for the chapters listed) and color just the marked words. Offline or refused: the BSB, whole verse colored.
  const credits = new Map();
  if (pickTr() === 'auto') {
    const todo = rows.slice(0, shown).filter(r => r.live && r.hits.some(it => it.kind === 'ink'));
    let miss = 0;
    for (let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map(async r => {
      try {
        const lv = await liveChapter(r.tr, r.b, r.c);
        if (lv.copyright) credits.set(r.tr, lv);
        for (const it of r.items) if (it.kind === 'ink') {
          if (!it.vs.every(([v]) => lv.verses[v] != null)) continue;
          it.vs = it.vs.map(([v]) => [v, lv.verses[v]]); it.text = it.vs.map(x => x[1]).join(' '); it.sameTr = true;
        }
      } catch (e) { miss++; }
    }));
    if (my !== renderSeq) return;
    if (miss) toast(`Couldn't load the live text for ${miss} chapter${miss === 1 ? '' : 's'}; showing the BSB there`);
  }
  const count = (n, w) => n ? `${n} ${w}${n === 1 ? '' : 's'}` : '';
  const hl = s => q ? esc(s).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`) : esc(s);
  const cut = s => s.length > 160 ? s.slice(0, 160) + '…' : s;
  const entry = it => {
    if (it.kind === 'img') return `<img class="ithumb ipic" data-img="${it.id}" alt="handwriting"><span class="fine">${it.v ? 'v' + it.v : ''}</span> <span class="vt">${hl(cut(it.text))}</span>`;
    if (it.kind !== 'ink') return `${it.kind === 'note' ? '<span class="nico">▤</span>' : ''}<span class="fine">${it.v ? 'v' + it.v : ''}</span> ${hl(cut(it.text))}`;
    // margin ink (handwriting) as a picture; ink on the words as highlight/underline on the verse text
    const margin = it.strokes.filter(inMargin), onText = it.strokes.filter(s => !inMargin(s));
    const hlc = (onText.find(s => s.t === 'hl') || {}).c, penc = (onText.find(s => s.t === 'pen') || {}).c;
    const style = [hlc ? `background:${inkColor(hlc, true)}` : '', penc ? `text-decoration:underline ${inkColor(penc)} 2px` : ''].filter(Boolean).join(';');
    const names = [...it.colors].map(colorName).filter(Boolean), many = it.vs.length > 1;
    const label = `<span class="fine">${it.v ? 'v' + it.v + (it.v2 > it.v ? '–' + it.v2 : '') : 'ink'}</span>`;
    // just the marked words colored inside the whole verse(s); if that can't be worked out, the whole text colored
    const exact = onText.length ? it.vs.map(([v, t]) => markedVerse(t, v, onText, it.sameTr, hl)) : null;
    const body = exact && exact.every(x => x != null)
      ? `<span class="vt">${it.vs.map(([v], k) => (many ? `<sup>${v}</sup>` : '') + exact[k]).join(' ')}</span>`
      : `<span class="vt"${style ? ` style="${style}"` : ''}>${many ? it.vs.map(([v, t]) => `<sup>${v}</sup>${hl(t)}`).join(' ') : hl(cut(it.text))}</span>`;
    return `${margin.length ? thumb(margin) : ''}${label} ${body}${names.length ? ` <span class="cname">${names.map(hl).join(', ')}</span>` : ''}`;
  };
  // color categories: tap to filter; "Name colors" to label them
  const groups = colorGroups(used);
  const dot = g => { const a = g.pen ? inkColor(g.pen) : inkColor(g.hl, true), z = g.hl ? inkColor(g.hl, true) : a; return `<span class="dot" style="background:linear-gradient(90deg,${a} 50%,${z} 50%)"></span>`; };
  const chips = groups.filter(g => g.used || g.name || namingColors).map(g =>
    `<button class="cchip${colorFilter === g.k ? ' on' : ''}" data-c="${g.k}" title="${esc(g.name || 'Unnamed color')}">${dot(g)}${esc(g.name)}</button>`).join('');
  let lastNb = null;
  const pick = pickTr(), mine = [...new Set(notebooks.map(n => n.tr))].filter(stored);
  const trSel = mine.length > 1 ? `<label class="fine trsel">Verse text <select id="stuffTr">
      <option value="auto"${pick === 'auto' ? ' selected' : ''}>Each notebook's own</option>
      ${mine.map(id => `<option value="${id}"${pick === id ? ' selected' : ''}>${esc(trById(id).name)}</option>`).join('')}</select></label>` : '';
  const nbSel = notebooks.length > 1 ? `<label class="fine trsel">Notebook <select id="stuffNb">
      <option value="">All notebooks</option>
      ${notebooks.map(n => `<option value="${esc(n.id)}"${onlyNb === n.id ? ' selected' : ''}>${esc(`${trById(n.tr).name} · ${n.name}`)}</option>`).join('')}</select></label>` : '';
  const kbar = `<div class="cbar kbar">${KINDS.map(([k, n]) => `<button class="cchip kchip${kinds.has(k) ? ' on' : ''}" data-k="${k}" title="Show or hide ${n.slice(2).toLowerCase()} (double-tap: only this)">${n}</button>`).join('')}<button class="mini" data-kp="write,note,text" title="Only what you wrote: writing, sticky notes, text boxes">Takeaways</button><button class="mini" data-kp="${KINDS.map(k => k[0])}">All</button></div>`;
  list.innerHTML = kbar + `<div class="cbar">${chips}<button class="mini" id="nameColors">${namingColors ? 'Done' : 'Name colors'}</button>${nbSel}${trSel}</div>
    ${namingColors ? '<p class="fine">Tap a color to name it (e.g. yellow = promises). Then search the name, or tap the color, to see everything you marked with it.</p>' : ''}` +
    (rows.length ? rows.slice(0, shown).map((r, i) => `${notebooks.length > 1 && r.nbId !== lastNb ? `<h4 class="nbhead">${esc((lastNb = r.nbId, r.nbName))}</h4>` : ''}<div class="schap">
      <button class="sgo" data-i="${i}"><b>${r.name}</b> <span class="fine">${[count(r.items.filter(x => x.kind === 'ink').length, 'marked passage'), count(r.items.filter(x => x.kind === 'img').length, 'handwriting picture'), count(r.items.filter(x => x.kind === 'text').length, 'text box'), count(r.items.filter(x => x.kind === 'note').length, 'sticky note')].filter(Boolean).join(' · ')}</span></button>
      ${r.hits.map((it, j) => `<button class="snip${it.kind === 'ink' ? ' ink' : ''}" data-i="${i}" data-j="${j}">${entry(it)}</button>`).join('')}
    </div>`).join('') + (rows.length > shown ? `<button class="add" id="moreNotes">Show more (${rows.length - shown} more chapters)</button>` : '')
    : `<p class="fine">${q || colorFilter ? 'Nothing matches. Searches look at your typed notes, the text of verses you marked, and your color names.' : 'No notes yet. Anything you write, type or stick on a chapter shows up here.'}</p>`) +
    [...credits].map(([id, r]) => `<p class="fine">${esc(trById(id).name)}: ${esc(r.copyright)} ${viaHtml(r.src || trById(id).src)} Shown live; not saved.</p>`).join('');
  list.querySelectorAll('.kchip').forEach(el => {
    const set = ks => { localStorage.setItem('ib.stuffKinds', JSON.stringify([...ks])); render(); };
    el.onclick = () => { const ks = kindsOn(), k = el.dataset.k; if (ks.has(k)) { if (ks.size > 1) ks.delete(k); } else ks.add(k); set(ks); };
    el.ondblclick = () => set(new Set([el.dataset.k]));
  });
  list.querySelectorAll('[data-kp]').forEach(el => el.onclick = () => { localStorage.setItem('ib.stuffKinds', JSON.stringify(el.dataset.kp.split(','))); render(); });
  list.querySelectorAll('img[data-img]').forEach(async el => { const r = await getMeta('_img/' + el.dataset.img).catch(() => null); if (r && r.data) el.src = r.data; else el.remove(); });
  $('#nameColors').onclick = () => { namingColors = !namingColors; render(); };
  if ($('#stuffTr')) $('#stuffTr').onchange = e => { localStorage.setItem('ib.stuffTr', e.target.value); render(); };
  if ($('#stuffNb')) $('#stuffNb').onchange = e => { localStorage.setItem('ib.stuffNb', e.target.value); shown = 40; render(); };
  if ($('#moreNotes')) $('#moreNotes').onclick = () => { shown += 60; render(); };
  list.querySelectorAll('.cchip[data-c]').forEach(el => el.onclick = async () => {
    const g = groups.find(x => x.k === el.dataset.c);
    if (!g) return;
    if (namingColors) {
      const n = await ask('Name for this color (leave empty to clear):', { input: g.name });
      if (n === null) return;
      for (const c of g.cs) { if (n.trim()) marks.colors[c] = n.trim(); else delete marks.colors[c]; }
      saveMarks(); render();
    } else { colorFilter = colorFilter === g.k ? null : g.k; shown = 40; render(); }
  });
  list.querySelectorAll('.sgo[data-i]').forEach(el => el.onclick = async () => { const r = rows[+el.dataset.i]; await switchTo(r.nbId); go(r.b, r.c); });
  list.querySelectorAll('.snip').forEach(el => el.onclick = async () => {
    const r = rows[+el.dataset.i], it = r.hits[+el.dataset.j];
    await switchTo(r.nbId);
    await go(r.b, r.c, it.v || null);
    if (it.kind === 'note') {
      const p = pageFor(r.b, r.c), n = p && p.notes.find(x => x.id === it.id);
      if (n) openNote(p, n);
    }
  });
}

async function renderTrash() {
  const items = await trashList(), ago = t => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d + ' days ago'; };
  if (tab !== 'trash') return;
  list.innerHTML = '<p class="fine">Deleted notebooks, sermons, sticky notes and reading plans stay here for 30 days. The trash is kept on this device only.</p>' +
    (items.length ? items.map(t => `<div class="srow"><span><b>${esc(t.label)}</b><br><span class="fine">Deleted ${ago(t.at)} · ${30 - Math.floor((Date.now() - t.at) / 864e5)} days left</span></span><button class="mini" data-rest="${t.id}">Restore</button></div>`).join('') +
      '<button class="add" id="emptyTrash">Empty trash now</button>'
      : '<p class="fine">The trash is empty.</p>');
  list.querySelectorAll('[data-rest]').forEach(b => b.onclick = async () => { b.disabled = true; if (await restore(b.dataset.rest)) toast('Restored'); });
  const e = $('#emptyTrash');
  if (e) e.onclick = async () => { if (await ask('Permanently delete everything in the trash? This can\'t be undone.', { ok: 'Empty trash' })) emptyTrash(); };
}
function renderHistory() {
  const h = hist();
  const when = t => { const d = new Date(t), today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
  list.innerHTML = h.length ? h.map((x, i) => `<button class="sgo hrow" data-i="${i}"><b>${refName(x.b, x.c)}</b><span class="fine">${when(x.at)}</span></button>`).join('') +
    '<button class="add" id="clearHist">Clear history</button>'
    : '<p class="fine">Chapters you read show up here.</p>';
  list.querySelectorAll('.hrow').forEach(el => el.onclick = () => { const x = h[+el.dataset.i]; go(x.b, x.c); });
  const ch = $('#clearHist'); if (ch) ch.onclick = () => { localStorage.removeItem('ib.hist'); render(); };
}

loadMarks();
on('notebook', () => { if (!$('#stuff').hidden && tab === 'notes') render(); });

// ---- Sermons: your sermon pages
function renderSermons() {
  const items = sermonList($('#sfilter').value);
  list.innerHTML = `<div class="srowbtns"><button class="add" id="newSermon">+ New sermon</button>
      <button class="add" id="impSermons" title="Add sermons from a .json file (skips ones you already have)">Import…</button>
      <input type="file" id="impSermonsFile" accept=".json,application/json" hidden></div>` +
    (items.map((it, i) => `<div class="srow"><span class="dot"></span>
      <button class="sgo" data-i="${i}"><b>${esc(it.s.title || 'Untitled')}</b> <span class="fine">${esc([it.s.date, it.s.speaker].filter(Boolean).join(' · '))}</span><br>
      <span class="fine">${esc(passageLabels(it.s))}</span></button></div>`).join('') || '<p class="fine">No sermons yet. Each one is marked beside its passages in your Bible.</p>');
  $('#newSermon').onclick = newSermon;
  $('#impSermons').onclick = () => $('#impSermonsFile').click();
  $('#impSermonsFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = await importSermons(JSON.parse(await f.text()));
      toast(`Sermons: ${r.added} added${r.skipped ? `, ${r.skipped} skipped (already here or empty)` : ''}`);
      render();
    } catch (err) { toast(`Couldn't import: ${err.message}`); }
  };
  list.querySelectorAll('.sgo[data-i]').forEach(el => el.onclick = () => openItem(items[+el.dataset.i]));
}

// ---- Tags (tags.js): every tag with a count; tap one for what's under it.
let openTag = null;
async function renderTags() {
  const all = await collectTags();
  if (openTag && !all.has(openTag)) openTag = null;
  if (!openTag) {
    const names = [...all.keys()].sort();
    list.innerHTML = names.length
      ? `<p class="fine">Tag verses from the Study panel (<i>+ tag</i> under its header), or type #words in sticky notes, text boxes and sermon pages.</p><div class="tagcloud">${names.map(t => `<button class="tagchip big" data-t="${esc(t)}">#${esc(t)} <i>${all.get(t).length}</i></button>`).join('')}</div>`
      : '<p class="fine">No tags yet. Tag a verse from the Study panel (<i>+ tag</i> under its header), or type a #hashtag (like #prayer) in a sticky note, text box or sermon page.</p>';
    list.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { openTag = b.dataset.t; renderTags(); });
    return;
  }
  const items = all.get(openTag).slice().sort((a, b) => (a.kind === 'sermon') - (b.kind === 'sermon') || (a.b - b.b) || (a.c - b.c) || ((a.v || 0) - (b.v || 0)));
  const kindName = { verse: 'verse', note: 'sticky note', text: 'text box', sermon: 'sermon' };
  list.innerHTML = `<div class="thead"><button class="back">‹ All tags</button><b>#${esc(openTag)}</b> <span class="fine">${items.length}</span></div>` +
    items.map((it, i) => {
      const nb = it.nb && it.nb !== 'main' ? nbById(it.nb) : null;
      const head = it.kind === 'sermon' ? esc(it.label) : `${refName(it.b, it.c)}${it.v ? ':' + it.v : ''}${nb ? ` <i class="fine">(${esc(nb.name)})</i>` : ''}`;
      const body = it.kind === 'verse' ? esc(verseText(it.b, it.c + 1, it.v) || '') : esc(it.snippet || '');
      return `<button class="hit" data-i="${i}"><b>${head}</b> <span class="fine">${kindName[it.kind]}</span><br>${body}</button>`;
    }).join('');
  list.querySelector('.back').onclick = () => { openTag = null; renderTags(); };
  list.querySelectorAll('.hit').forEach(el => el.onclick = async () => {
    const it = items[+el.dataset.i];
    if (it.kind === 'sermon') { const s = sermons.find(x => x.id === it.id); if (s) openSermon(s); return; }
    if (it.nb && it.nb !== st.nb && nbById(it.nb)) await switchTo(it.nb);
    await go(it.b, it.c, it.v || null);
    if (it.kind === 'note') { const p = pageFor(it.b, it.c), n = p && p.notes.find(x => x.id === it.id); if (n) openNote(p, n); }
  });
}
