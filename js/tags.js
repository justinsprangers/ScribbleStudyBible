// Tags: two kinds, listed together in My Stuff → Tags.
//   Verse tags: put on a verse from the Study panel's tag bar. IndexedDB "_tags" = {"JHN.3.16": ["love", ...]}
//     (chapter 1-based; merge.js unions them per verse when two devices changed them).
//   #hashtags: typed anywhere in a sticky note, text box or sermon page (e.g. "#prayer"). Found by reading the
//     records when the Tags tab opens, so there's nothing extra to store.
// Tags are lower-case words (letters, digits, - and _); spaces become "-".
import { $, B, esc, emit, on, ask, refName } from './core.js';
import { getMeta, putMeta, allRecords } from './store.js';

const KEY = '_tags';
let tags = {};
const bookIndex = Object.fromEntries(B.map((b, i) => [b.code, i]));
export const clean = t => String(t || '').trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 40);
const vkey = f => `${B[f.b].code}.${f.c + 1}.${f.v}`;
const HASH = /(^|[^\p{L}\p{N}&#])#([\p{L}][\p{L}\p{N}_-]{0,39})/gu;
export const hashtags = s => [...String(s || '').matchAll(HASH)].map(m => m[2].toLowerCase());

export async function loadTags() { tags = (await getMeta(KEY)) || {}; emit('tags'); return tags; }
const save = () => putMeta(KEY, tags).then(() => emit('tags'));
export const tagsFor = f => tags[vkey(f)] || [];
export async function addTag(f, t) {
  t = clean(t); if (!t) return;
  const k = vkey(f), list = tags[k] || [];
  if (!list.includes(t)) { tags[k] = [...list, t].sort(); await save(); }
}
export async function removeTag(f, t) {
  const k = vkey(f);
  tags[k] = (tags[k] || []).filter(x => x !== t);
  if (!tags[k].length) delete tags[k];
  await save();
}
export const allTagNames = () => [...new Set(Object.values(tags).flat())].sort();

// ---- Study panel tag bar for the focused verse
export function renderTagBar(el, f) {
  if (!el || !f) return;
  const list = tagsFor(f);
  // Chips show under the header only when the verse has tags; the header's # button adds one.
  el.innerHTML = list.length ? list.map(t => `<span class="tagchip">#${esc(t)}<button data-x="${esc(t)}" title="Remove tag">✕</button></span>`).join('') +
    `<button class="tagadd" title="Tag ${esc(refName(f.b, f.c))}:${f.v}">+ Tag</button>` : '';
  const btn = document.getElementById('stTag');
  if (btn) { btn.classList.toggle('on', !!list.length); btn.title = `Tag ${refName(f.b, f.c)}:${f.v}`; }
  el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => removeTag(f, b.dataset.x).then(() => renderTagBar(el, f)));
  const add = async () => {
    const known = allTagNames();
    const t = await ask(`Tag ${refName(f.b, f.c)}:${f.v} (one word or a short phrase${known.length ? `; yours so far: ${known.slice(0, 12).join(', ')}${known.length > 12 ? '…' : ''}` : ''}):`, { input: '', ok: 'Add tag' });
    if (t) { for (const x of t.split(',')) await addTag(f, x); renderTagBar(el, f); }
  };
  if (el.querySelector('.tagadd')) el.querySelector('.tagadd').onclick = add;
  if (btn) btn.onclick = add;
}

// ---- everything tagged, for My Stuff
// -> Map(tag -> [{kind: 'verse'|'note'|'text'|'sermon', b, c, v, nb, id, label, snippet}])
export async function collect() {
  const all = await allRecords(), out = new Map();
  const add = (t, item) => { if (!out.has(t)) out.set(t, []); out.get(t).push(item); };
  for (const [k, list] of Object.entries(all[KEY] || tags)) {
    const [code, c, v] = k.split('.'); const b = bookIndex[code];
    if (b == null) continue;
    for (const t of list) add(t, { kind: 'verse', b, c: +c - 1, v: +v, nb: null });
  }
  for (const [key, rec] of Object.entries(all)) {
    if (!rec) continue;
    if (key.startsWith('_sermon/')) {
      for (const t of new Set(hashtags((rec.title || '') + ' ' + (rec.t || '')))) add(t, { kind: 'sermon', id: rec.id, label: rec.title || 'Sermon', snippet: snip(rec.t, t), date: rec.date });
      continue;
    }
    const m = key.match(/^(?:(.+)\/)?([1-3A-Z]{3})\.(\d+)$/);
    if (!m || bookIndex[m[2]] == null) continue;
    const b = bookIndex[m[2]], c = +m[3] - 1, nb = m[1] || 'main';
    for (const n of rec.notes || []) for (const t of new Set(hashtags(n.t))) add(t, { kind: 'note', b, c, v: n.a ? n.a.v : null, nb, id: n.id, snippet: snip(n.t, t) });
    for (const x of rec.texts || []) for (const t of new Set(hashtags(x.t))) add(t, { kind: 'text', b, c, v: x.a ? x.a.v : null, nb, snippet: snip(x.t, t) });
  }
  return out;
}
function snip(s, t) {
  s = String(s || '').replace(/\s+/g, ' ');
  const i = s.toLowerCase().indexOf('#' + t);
  return (i > 40 ? '…' : '') + s.slice(Math.max(0, i - 40), i + 80) + (i + 80 < s.length ? '…' : '');
}

on('synced', keys => { if (!keys || keys.includes(KEY)) loadTags(); });
loadTags();
