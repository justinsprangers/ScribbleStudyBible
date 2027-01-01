// Tags: two kinds, listed together in My Stuff → Tags.
//   Verse tags: put on a verse from the Study panel's tag bar. IndexedDB "_tags" = {"JHN.3.16": ["love", ...]}
//     (chapter 1-based; merge.js unions them per verse when two devices changed them).
//   #hashtags: typed anywhere in a sticky note, text box or sermon page (e.g. "#prayer"). Found by reading the
//     records when the Tags tab opens, so there's nothing extra to store.
// Tags are lower-case words (letters, digits, - and _); spaces become "-".
// Groups: "_taggroups" = {groups: [{n: 'Prophecy', t: [tags]}], names: {tag: 'Name shown'}, alias: {old tag: tag}, at}.
//   A tag in a group is a subgroup. A merged tag stays in alias, so an old #hashtag still lands in the right place.
import { $, B, esc, emit, on, ask, refName } from './core.js';
import { getMeta, putMeta, allRecords } from './store.js';

const KEY = '_tags', GKEY = '_taggroups';
let tags = {}, tree = { groups: [], names: {}, alias: {} };
const bookIndex = Object.fromEntries(B.map((b, i) => [b.code, i]));
export const clean = t => String(t || '').trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 40);
const vkey = f => `${B[f.b].code}.${f.c + 1}.${f.v}`;
const HASH = /(^|[^\p{L}\p{N}&#])#([\p{L}][\p{L}\p{N}_-]{0,39})/gu;
export const hashtags = s => [...String(s || '').matchAll(HASH)].map(m => m[2].toLowerCase());

export async function loadTags() {
  tags = (await getMeta(KEY)) || {};
  const g = (await getMeta(GKEY)) || {};
  tree = { groups: g.groups || [], names: g.names || {}, alias: g.alias || {} };
  emit('tags'); return tags;
}
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : undefined;
const canon = t => own(tree.alias, t) || t;
export const tagName = t => own(tree.names, t) || '#' + t;
// What was typed -> the tag: the tag itself, a merged tag's new home, or the tag shown under that name.
export function resolve(s) {
  const c = canon(clean(s));
  return own(tree.names, c) ? c : Object.keys(tree.names).find(k => clean(tree.names[k]) === c) || c;
}
export const tagGroups = () => tree.groups;
export const groupOf = t => tree.groups.findIndex(g => g.t.includes(t));
const saveTree = () => putMeta(GKEY, { ...tree, at: Date.now() }).then(() => emit('tags'));
const save = () => putMeta(KEY, tags).then(() => emit('tags'));
export const tagsFor = f => [...new Set((tags[vkey(f)] || []).map(canon))];
export async function addTag(f, t) {
  t = resolve(t); if (!t) return;
  const k = vkey(f), list = (tags[k] || []).map(canon);
  if (!list.includes(t)) { tags[k] = [...list, t].sort(); await save(); }
}
export async function removeTag(f, t) {
  const k = vkey(f);
  tags[k] = (tags[k] || []).filter(x => canon(x) !== t);
  if (!tags[k].length) delete tags[k];
  await save();
}
export const allTagNames = () => [...new Set([...tree.groups.flatMap(g => g.t), ...Object.values(tags).flat().map(canon)])].map(t => tagName(t).replace(/^#/, '')).sort((a, b) => a.localeCompare(b));

// ---- groups and subgroups (My Stuff → Tags, tagview.js)
export async function addGroup(n) { tree.groups.push({ n, t: [] }); await saveTree(); }
export async function renameGroup(i, n) { tree.groups[i].n = n; await saveTree(); }
export async function shiftGroup(i, d) { const g = tree.groups, j = i + d; if (j < 0 || j >= g.length) return; [g[i], g[j]] = [g[j], g[i]]; await saveTree(); }
export async function removeGroup(i) { tree.groups.splice(i, 1); await saveTree(); }          // its tags stay, ungrouped
export async function setGroup(t, i) {
  for (const g of tree.groups) g.t = g.t.filter(x => x !== t);
  if (tree.groups[i]) tree.groups[i].t.push(t);
  await saveTree();
}
export async function addSub(i, name) {
  const t = resolve(name); if (!t) return;
  if (!own(tree.names, t)) tree.names[t] = name.trim();
  await setGroup(t, i);
}
export async function renameTag(t, name) { tree.names[t] = name.trim(); await saveTree(); }    // only the name shown changes
export async function mergeTag(from, into) {
  if (from === into) return;
  for (const [k, list] of Object.entries(tags)) if (list.some(x => canon(x) === from)) tags[k] = [...new Set(list.map(x => canon(x) === from ? into : x))].sort();
  for (const [a, b] of Object.entries(tree.alias)) if (b === from) tree.alias[a] = into;
  delete tree.alias[into]; tree.alias[from] = into; delete tree.names[from];
  for (const g of tree.groups) g.t = g.t.filter(x => x !== from);
  await save(); await saveTree();
}
export async function deleteTag(t) {
  for (const k of Object.keys(tags)) { tags[k] = tags[k].filter(x => canon(x) !== t); if (!tags[k].length) delete tags[k]; }
  for (const g of tree.groups) g.t = g.t.filter(x => x !== t);
  for (const [a, b] of Object.entries(tree.alias)) if (b === t) delete tree.alias[a];
  delete tree.names[t];
  await save(); await saveTree();
}

// A sorting file: {app: 'Scribble tags', groups: [{n, t: [[tag, name], ...]}], alias: {old: tag},
//   verses: {"JHN.3.16": {from: [old tags], to: [tags]}}, notes: [{ref: 'GEN.22.1', id, t}]}.
// On each verse the "from" tags are replaced by "to"; other tags on it stay. A verse that has none of its "from"
// tags any more is left alone (you changed it since); with no "from" the tags are simply added.
export function sortTags(have, plan) {
  const out = { ...have }; let changed = 0, left = 0;
  for (const [k, { from = [], to = [] }] of Object.entries(plan.verses || {})) {
    const [code, c, v] = k.split('.'), now = own(have, k) || [];
    if (bookIndex[code] == null || !(+c > 0) || !(+v > 0)) continue;
    if (from.length && !now.some(t => from.includes(t))) { left++; continue; }
    const next = [...new Set([...now.filter(t => !from.includes(t)), ...to.map(clean).filter(Boolean)])].sort();
    if (next.length) out[k] = next; else delete out[k];
    changed++;
  }
  return { tags: out, changed, left };
}
export async function applySort(plan) {
  const r = sortTags(tags, plan), names = {}, groups = [];
  for (const g of plan.groups) groups.push({ n: String(g.n), t: g.t.map(([t, n]) => { t = clean(t); names[t] = String(n); return t; }) });
  // Groups you already had keep their other tags.
  const placed = new Set(groups.flatMap(g => g.t));
  for (const g of tree.groups) {
    const rest = g.t.filter(t => !placed.has(t) && !own(plan.alias || {}, t)), same = groups.find(x => x.n === g.n);
    if (same) same.t.push(...rest); else if (rest.length) groups.push({ n: g.n, t: rest });
  }
  const alias = { ...tree.alias };
  for (const [a, b] of Object.entries(plan.alias || {})) if (!placed.has(a) && placed.has(b)) alias[a] = b;
  for (const t of placed) delete alias[t];
  tags = r.tags; tree = { groups, names: { ...tree.names, ...names }, alias };
  await save(); await saveTree();
  return r;
}

// ---- Study panel tag bar for the focused verse
export function renderTagBar(el, f) {
  if (!el || !f) return;
  const list = tagsFor(f);
  // Chips show under the header only when the verse has tags; the header's # button adds one.
  el.innerHTML = list.length ? list.map(t => `<span class="tagchip">${esc(tagName(t))}<button data-x="${esc(t)}" title="Remove tag" aria-label="Remove tag">✕</button></span>`).join('') +
    `<button class="tagadd" title="Tag ${esc(refName(f.b, f.c))}:${f.v}">+ Tag</button>` : '';
  const btn = document.getElementById('stTag');
  if (btn) { btn.classList.toggle('on', !!list.length); btn.title = `Tag ${refName(f.b, f.c)}:${f.v}`; }
  el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => removeTag(f, b.dataset.x).then(() => renderTagBar(el, f)));
  const add = async () => {
    const known = allTagNames();
    const t = await ask(`Tag ${refName(f.b, f.c)}:${f.v} (${known.length ? 'pick one from the list, or type a new one' : 'one word or a short phrase'}):`, { input: '', ok: 'Add tag', list: known });
    if (t) { for (const x of t.split(',')) await addTag(f, x); renderTagBar(el, f); }
  };
  if (el.querySelector('.tagadd')) el.querySelector('.tagadd').onclick = add;
  if (btn) btn.onclick = add;
}

// ---- everything tagged, for My Stuff
// -> Map(tag -> [{kind: 'verse'|'note'|'text'|'sermon', b, c, v, nb, id, label, snippet}])
export async function collect() {
  const all = await allRecords(), out = new Map();
  const add = (t, item) => { t = resolve(t); if (!out.has(t)) out.set(t, []); out.get(t).push(item); };
  for (const [k, list] of Object.entries(all[KEY] || tags)) {
    const [code, c, v] = k.split('.'); const b = bookIndex[code];
    if (b == null) continue;
    for (const t of new Set(list.map(canon))) add(t, { kind: 'verse', b, c: +c - 1, v: +v, nb: null });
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

on('synced', keys => { if (!keys || keys.includes(KEY) || keys.includes(GKEY)) loadTags(); });
loadTags();
