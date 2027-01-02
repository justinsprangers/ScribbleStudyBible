// Sermon pages, listed in My Stuff → Sermons and marked beside their passages on the page: title, date, speaker,
// church, passages, typed text and handwriting (the sticky-note panel, made wide). Stored in IndexedDB as
// "_sermon/<id>", so backups and sync include them. Older sermons come in once through Import… (a .json file).
import { $, B, st, esc, on, emit, show, toast, ask, offX } from './core.js';
import { getPrefix, putMeta, getMeta, deleteKeys, remoteBase } from './store.js';
import { guarded } from './asks.js';
import { openNote, openNoteId, closeNote, refreshNote } from './notes.js';
import { markSources } from './marks.js';
import { findBook } from './search.js';
import { open as openAt } from './viewer.js';
import { toTrash } from './trash.js';

export const sermons = [];             // your sermon pages
const today = () => new Date().toISOString().slice(0, 10);

// ---- passages: "John 3:1-21; Romans 5:8; 6:23" -> [{b, c, v, c2, v2, label}] (c is 0-based, v 0 = whole chapter)
export function parsePassages(text) {
  const out = []; let book = -1;
  for (const part of String(text || '').split(/[;\n]+/)) {
    const m = part.trim().match(/^((?:[1-3]\s*)?[A-Za-z][A-Za-z .]*?)?\s*(\d+)(?:\s*:\s*(\d+))?(?:\s*[-–—]\s*(\d+)(?:\s*:\s*(\d+))?)?$/);
    if (!m) continue;
    if (m[1]) { book = findBook(m[1]); if (book < 0) continue; } else if (book < 0) continue;
    const c = +m[2] - 1; if (c < 0 || c >= B[book].ch.length) continue;
    const v = m[3] ? +m[3] : 0;
    let c2 = c, v2 = v;
    if (m[4]) { if (m[5]) { c2 = +m[4] - 1; v2 = +m[5]; } else if (v) v2 = +m[4]; else { c2 = +m[4] - 1; v2 = 0; } }
    c2 = Math.min(Math.max(c2, c), B[book].ch.length - 1);
    const label = `${B[book].name} ${c + 1}${v ? ':' + v : ''}` + (c2 !== c ? `–${c2 + 1}${v2 ? ':' + v2 : ''}` : v2 !== v ? `–${v2}` : '');
    out.push({ b: book, c, v, c2, v2, label });
  }
  return out;
}
// A sermon page has its Text (the passage preached, `text`) and Related verses (`refs`). Pages from before v115
// have only `refs`, which then counts as the text. Markers go beside the text only; related verses are links.
const passagesOf = s => s._p || (s._p = parsePassages(s.refs != null ? s.refs : (s.passages || []).join('; ')));
const hasText = s => !!(s.text && s.text.trim());
const textOf = s => hasText(s) ? (s._t || (s._t = parsePassages(s.text))) : passagesOf(s);
const relatedOf = s => hasText(s) ? passagesOf(s) : [];

// ---- markers on the page: one per sermon, in the narrow gap right at the text's edge (never on the margin's
// writing area: margin 0-400, text 440-1040 on the left layout; text 40-640, margin 680+ on the right), at the passage's
// first verse in that chapter (verse 1 for chapters it continues into)
markSources.push((b, c) => {
  const out = [];
  const add = s => {
    for (const p of textOf(s)) {
      if (p.b !== b || c < p.c || c > p.c2) continue;
      const v = c === p.c && p.v ? p.v : 1;
      const i = out.filter(o => o.v === v).length;
      out.push({ sermon: true, v, el: page => marker(page, s, v, i) });
      break;
    }
  };
  for (const s of sermons) add(s);
  return out;
});
function marker(page, s, v, i) {
  const d = document.createElement('button');
  d.className = 'smark';
  d.dataset.v = v; d.dataset.i = i;
  d.title = `Sermon: ${s.title || 'Untitled'}${s.date ? ' (' + s.date + ')' : ''}`;
  d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/></svg>';
  d.style.left = (st.side === 'right' ? 640 : 400) + 'px';   // the marker is 40 wide (28 + padding + border): fills the gap exactly
  d.style.top = ((page.vy[v] ?? 40) - 6 + i * 30) + 'px';
  d.addEventListener('pointerdown', e => e.stopPropagation());
  d.onclick = () => openSermon(s);
  return d;
}
const refresh = () => { emit('marks'); emit('sermons'); };

// ---- your sermon pages
export async function loadSermons() {
  const recs = (await getPrefix('_sermon/')) || [];
  // The open sermon keeps its object (its panel saves through it), but takes over what another device changed,
  // unless there are edits here still to be saved.
  const live = sermons.find(s => s.id === openNoteId()), rec = live && recs.find(s => s.id === live.id);
  const mine = live && (pending === live || (!rec && !live.updated));      // unsaved edits, or new and never saved
  for (const k of [...remoteBase.keys()]) if (k.startsWith('_sermon/') && !(mine && k === '_sermon/' + live.id)) remoteBase.delete(k);   // read fresh here
  sermons.length = 0;
  for (const s of recs) if (s !== rec) sermons.push(s);
  if (live && (rec || mine)) sermons.push(live);
  if (live && !mine) {
    if (!rec) closeNote();                                                  // deleted on another device
    else if (rec.updated !== live.updated) { Object.assign(live, rec); refreshNote(live); }
  }
  // The BibleNotes link was removed in v116: clear what it left on this device.
  if (localStorage.getItem('ib.bnUrl') != null || await getMeta('_bnotes')) {
    localStorage.removeItem('ib.bnUrl'); localStorage.removeItem('ib.bnToken'); await deleteKeys(['_bnotes']);
  }
  refresh();
}
const plain = s => ({ id: s.id, title: s.title, date: s.date, speaker: s.speaker, church: s.church, series: s.series || '', text: s.text || '', refs: s.refs, t: s.t, s: s.s, h: s.h, updated: Date.now() });
const blank = s => !s.title.trim() && !(s.text || '').trim() && !s.refs.trim() && !s.t.trim() && !s.s.length;
let saveT, pending = null;                      // pending = the sermon with edits not saved yet
function saveSoon(s) { pending = s; clearTimeout(saveT); saveT = setTimeout(() => saveNow(s), 600); }
async function saveNow(s) {
  clearTimeout(saveT); saveT = 0;
  if (!sermons.includes(s)) return;
  const key = '_sermon/' + s.id, rec = plain(s), t = s.updated = rec.updated, synced = remoteBase.has(key);
  const out = await guarded(key, rec);                              // another device changed it meanwhile: both kept
  if (out) await putMeta(key, out);
  if (pending === s && s.updated === t && !saveT) pending = null;
  if (synced && !pending) { remoteBase.delete(key); await loadSermons(); }
}

// Tabs (tabs.js fills these in; it imports this module): has(id), show(s) -> true if a tab holds it, add(s).
export const tabHook = { has: () => false, show: () => false, add: () => { } };
export async function dropBlank(s) {
  if (!blank(s)) return;
  const i = sermons.indexOf(s); if (i >= 0) sermons.splice(i, 1);
  await deleteKeys(['_sermon/' + s.id]);
}
export function newSermon(openIt = openSermon) {
  const last = sermons.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const s = { id: Date.now().toString(36), title: '', date: today(), speaker: '', church: last ? last.church : '', series: '', text: '', refs: '', t: '', s: [], h: 1400 };
  sermons.push(s);
  openIt(s);
}
export function openSermon(s, tab) {
  if (!tab && tabHook.show(s)) return;            // already open in a tab: go there
  // Stand-in for a chapter page: the note panel calls changed() after every edit.
  const host = { b: st.b, c: st.c, changed: () => saveSoon(s), fit() {} };
  openNote(host, s, {
    title: 'Sermon', tab, toTab: () => tabHook.add(s),
    head: el => {
      el.innerHTML = `<input class="stitle" placeholder="Title" value="${esc(s.title)}">
        <div class="srow2"><label>Date <input type="date" class="sdate" value="${esc(s.date || '')}"></label>
          <label>Speaker <input class="sspeaker" value="${esc(s.speaker || '')}"></label>
          <label>Church <input class="schurch" value="${esc(s.church || '')}"></label>
          <label>Series <input class="sseries" value="${esc(s.series || '')}"></label></div>
        <label class="sref">Text <input class="stext" placeholder="Passage preached, e.g. Luke 24:13-53" value="${esc(s.text || '')}"></label>
        <div class="spass stp"></div>
        <label class="sref">Related verses <input class="srefs" placeholder="e.g. John 3:16; Romans 5:8" value="${esc(s.refs || '')}"></label>
        <div class="spass srp"></div>`;
      const chipRow = (sel, ps, raw, empty) => {
        const box = el.querySelector(sel);
        box.innerHTML = ps.map((p, i) => `<button class="chip" data-i="${i}">${esc(p.label)}</button>`).join('') ||
          (raw.trim() ? '<span class="fine">Couldn\'t read those references. Use the form "John 3:1-21; Romans 5:8".</span>' : `<span class="fine">${empty}</span>`);
        box.querySelectorAll('.chip').forEach(b => b.onclick = () => { const p = ps[+b.dataset.i]; openAt(p.b, p.c, p.v || null); });
      };
      const chips = () => {
        delete s._p; delete s._t;
        chipRow('.stp', hasText(s) ? textOf(s) : [], s.text || '', 'The sermon is marked beside its text in your Bible.');
        chipRow('.srp', hasText(s) ? relatedOf(s) : passagesOf(s), s.refs || '', 'Other verses it mentions (links only).');
      };
      const bind = (cls, key, after) => el.querySelector(cls).addEventListener('input', e => { s[key] = e.target.value; saveSoon(s); if (after) after(); });
      bind('.stitle', 'title', () => emit('sermonTitle')); bind('.sdate', 'date'); bind('.sspeaker', 'speaker'); bind('.schurch', 'church'); bind('.sseries', 'series');
      let rt; const refsChanged = () => { chips(); clearTimeout(rt); rt = setTimeout(refresh, 500); };
      bind('.stext', 'text', refsChanged); bind('.srefs', 'refs', refsChanged);
      chips();
      if (blank(s)) setTimeout(() => el.querySelector('.stitle').focus(), 50);
    },
    onClose: async () => {
      if (blank(s) && !tabHook.has(s.id)) await dropBlank(s);
      else if (pending === s) await saveNow(s);
      refresh();
    },
    onDelete: async () => {
      if (!blank(s)) await toTrash('sermon', `Sermon: ${s.title || 'Untitled'}${s.date ? ' (' + s.date + ')' : ''}`, { ['_sermon/' + s.id]: plain(s) });
      sermons.splice(sermons.indexOf(s), 1);
      await deleteKeys(['_sermon/' + s.id]);
      refresh();
    },
  });
}

// ---- list for My Stuff
export function sermonList(q) {
  q = (q || '').toLowerCase().trim();
  const all = sermons.map(s => ({ s, mine: true }))
    .filter(({ s }) => !q || [s.title, s.speaker, s.church, s.series, s.date, s.text, s.refs, (s.passages || []).join(' '), s.t, s.notes].join(' ').toLowerCase().includes(q));
  return all.sort((a, b) => (b.s.date || '').localeCompare(a.s.date || ''));
}
export const openItem = it => openSermon(it.s);
export const passageLabels = s => textOf(s).map(p => p.label).join('; ');

// ---- import a file of sermons: {sermons: [{date, church, speaker, title, series, text, refs, notes}]}
// Adds only; a sermon with the same date, church and text as one you already have is skipped, so it's safe to
// run twice. Returns {added, skipped}.
export async function importSermons(json) {
  const list = Array.isArray(json) ? json : json && json.sermons;
  if (!Array.isArray(list)) throw new Error('No "sermons" list in that file');
  const norm = x => String(x || '').trim().toLowerCase();
  const sig = s => [norm(s.date), norm(s.church), norm(s.text || s.refs)].join('|');
  const have = new Set(sermons.map(sig));
  let added = 0, skipped = 0, n = 0;
  const base = Date.now();
  for (const x of list) {
    const s = { id: (base + n++).toString(36), title: String(x.title || ''), date: String(x.date || ''), speaker: String(x.speaker || ''),
      church: String(x.church || ''), series: String(x.series || ''), text: String(x.text || ''), refs: String(x.refs || ''),
      t: String(x.notes != null ? x.notes : x.t || ''), s: [], h: 1400 };
    if (blank(s) || have.has(sig(s))) { skipped++; continue; }
    have.add(sig(s)); sermons.push(s); added++;
    await putMeta('_sermon/' + s.id, plain(s));
  }
  refresh();
  return { added, skipped };
}

export const sermonsReady = loadSermons();
