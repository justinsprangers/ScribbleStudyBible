// Merging when the same record changed on two devices before they synced (e.g. both offline).
// Each device remembers a short summary (digest) of every record as it was at its last sync, the "base". With it a merge
// can tell "deleted here" from "never had it", and a moved stroke from a new one:
//   added on either device -> kept                       removed on one, untouched on the other -> stays removed
//   changed on one -> that change                        removed on one, changed on the other -> the changed one stays
//   the same thing changed differently on both -> the newer one is used for now and the user is asked (review.js)
// Without a base (first sign-in, "Download everything again") nothing counts as removed: everything from both is kept.
// Pure functions, no DOM: test.html checks them. What to ask is returned in `asks`, never decided silently.
//   chapter pages, sermons: every stroke, and each part of a text box / note / picture / sermon, on its own
//   _notebooks, _marks, _tags, _layouts: entry by entry (never asks; a setting changed on both: the newer one)
//   anything else (reading plans...): null = the newer copy wins

const stable = x => x === undefined || x === null ? '' : typeof x !== 'object' ? JSON.stringify(x) : Array.isArray(x) ? '[' + x.map(stable).join() + ']'
  : '{' + Object.keys(x).sort().filter(k => x[k] !== undefined && x[k] !== null).map(k => k + ':' + stable(x[k])).join() + '}';
export function hash(x) {                                         // cyrb53: 53 bits, plenty to tell one chapter's items apart
  const s = typeof x === 'string' ? x : stable(x);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const same = (a, b) => stable(a) === stable(b);

// ---- strokes. They have no id: `h` says it's exactly the same ink, `sig` that it's the same ink moved, resized or
// recolored (the pen pressures along it don't change). A two-point line has too little of that, so its length counts too.
export const strokeHash = s => hash([s.t, s.c, s.w, s.z || '', (s.p || []).join()].join('|'));
function sig(s) {
  const p = s.p || [], q = []; for (let i = 2; i < p.length; i += 3) q.push(p[i]);
  return hash([s.t, q.join(), q.length < 3 ? [Math.round(p[p.length - 3] - p[0]), Math.round(p[p.length - 2] - p[1])].join() : ''].join('|'));
}
const keyed = list => { const m = new Map(); for (const s of list || []) { let h = strokeHash(s), n = 1; while (m.has(h)) h = h.split('#')[0] + '#' + ++n; m.set(h, s); } return m; };
const strokeBase = list => [...keyed(list)].map(([h, s]) => [h, sig(s)]);
// -> {out, mine, theirs}: what's settled, and the ink both devices changed in their own way
function mergeStrokes(base, mine, theirs) {
  const B = new Map(base || []), M = keyed(mine), T = keyed(theirs);
  const gone = new Set([...B].filter(([h]) => !M.has(h) && !T.has(h)).map(([, g]) => g));
  const fresh = (A, O) => [...A].filter(([h, s]) => !B.has(h) && !O.has(h) && gone.has(sig(s)));
  let cm = fresh(M, T), ct = fresh(T, M);
  const both = new Set(cm.map(([, s]) => sig(s)).filter(g => ct.some(([, s]) => sig(s) === g)));
  cm = cm.filter(([, s]) => both.has(sig(s))); ct = ct.filter(([, s]) => both.has(sig(s)));
  const held = new Set([...cm, ...ct].map(([h]) => h));
  const out = [...M].filter(([h]) => !held.has(h) && (T.has(h) || !B.has(h))).concat([...T].filter(([h]) => !held.has(h) && !M.has(h) && !B.has(h)));
  return { out: out.map(x => x[1]), mine: cm.map(x => x[1]), theirs: ct.map(x => x[1]) };
}

// ---- text boxes, sticky notes, pictures, sermons: items with an id, compared part by part
const PARTS = {
  text: { place: ['x', 'y', 'w', 'z', 'a'], text: ['t'], color: ['c', 's'] },
  note: { place: ['x', 'y', 'z', 'a'], text: ['t'], color: ['c'] },
  img: { place: ['x', 'y', 'w', 'h', 'z', 'a'], picture: ['ink'] },
  sermon: { title: ['title'], date: ['date'], speaker: ['speaker'], church: ['church'], series: ['series'], outline: ['text'], passages: ['refs'], text: ['t'] },
};
const LISTS = { texts: 'text', notes: 'note', imgs: 'img' };
const partOf = (x, keys) => keys.map(k => x[k] ?? null);
const itemBase = (kind, x) => ({ ...Object.fromEntries(Object.entries(PARTS[kind]).map(([g, ks]) => [g, hash(partOf(x, ks))])), ...(x.s && Array.isArray(x.s) ? { s: strokeBase(x.s) } : {}) });
const changed = (kind, b, x) => stable(itemBase(kind, x)) !== stable(b);
// Text boxes from before v165 have no id: they get one from their own content, the same on every device.
export function withIds(list, kind = 'text') {
  const seen = new Set();
  return (list || []).map(x => {
    let id = x.id || 'h' + hash(Object.values(PARTS[kind]).map(ks => partOf(x, ks))), n = 1; const id0 = id;
    while (seen.has(id)) id = id0 + '#' + ++n;
    seen.add(id); return x.id === id ? x : { ...x, id };
  });
}
function mergeItem(kind, b, m, t, newer) {
  const win = newer ? m : t, lose = newer ? t : m, shown = { ...lose, ...win }, other = { ...win, ...lose }, diff = [];
  const put = (o, from, ks) => { for (const k of ks) if (from[k] === undefined) delete o[k]; else o[k] = from[k]; };
  for (const [g, ks] of Object.entries(PARTS[kind])) {
    const hm = hash(partOf(m, ks)), ht = hash(partOf(t, ks)), hb = b && b[g];
    if (hm === ht || ht === hb) { put(shown, m, ks); put(other, m, ks); }
    else if (hm === hb) { put(shown, t, ks); put(other, t, ks); }
    else { put(shown, win, ks); put(other, lose, ks); diff.push(g); }
  }
  if (Array.isArray(m.s) || Array.isArray(t.s)) if (kind === 'note' || kind === 'sermon') {
    const r = mergeStrokes(b && b.s, m.s, t.s);
    shown.s = r.out.concat(newer ? r.mine : r.theirs); other.s = r.out.concat(newer ? r.theirs : r.mine);
    if (r.mine.length) diff.push('drawing');
  }
  if (kind !== 'img' && (m.h || t.h)) shown.h = other.h = Math.max(m.h || 0, t.h || 0);
  return { shown, other: diff.length ? other : null, diff };
}
function mergeList(kind, base, mine, theirs, newer, asks) {
  const M = new Map(withIds(mine, kind).map(x => [x.id, x])), T = new Map(withIds(theirs, kind).map(x => [x.id, x])), out = [];
  for (const id of new Set([...M.keys(), ...T.keys()])) {
    const m = M.get(id), t = T.get(id), b = base && base[id];
    if (!m || !t) { const x = m || t; if (!b || changed(kind, b, x)) out.push(x); continue; }   // new, or changed after the other device removed it
    const r = mergeItem(kind, b, m, t, newer);
    out.push(r.shown);
    if (r.other) asks.push({ kind, ref: id, other: r.other, diff: r.diff });
  }
  return out;
}

// ---- what is remembered of a record at a sync (undefined: nothing needed, the newer copy wins anyway)
const chapter = key => !key.startsWith('_'), sermon = key => key.startsWith('_sermon/');
export function digest(key, rec) {
  if (chapter(key)) {
    const r = rec || {}, d = { s: strokeBase(r.strokes), x: r.extra || 0 };
    for (const [l, kind] of Object.entries(LISTS)) d[l] = Object.fromEntries(withIds(r[l], kind).map(x => [x.id, itemBase(kind, x)]));
    return d;
  }
  if (sermon(key)) return rec ? itemBase('sermon', rec) : undefined;
  return ['_notebooks', '_marks', '_tags', '_layouts'].includes(key) || key.startsWith('_ask/') ? rec : undefined;
}

// Entry by entry, by key. pick(mine, theirs, base) when both have it.
function entries(base, mine, theirs, key, pick, eq = same) {
  const B = new Map((base || []).map(x => [key(x), x])), M = new Map((mine || []).map(x => [key(x), x])), T = new Map((theirs || []).map(x => [key(x), x])), out = [];
  for (const k of new Set([...T.keys(), ...M.keys()])) {
    const m = M.get(k), t = T.get(k), b = B.get(k);
    if (m && t) out.push(pick(m, t, b)); else if (!b || !eq(b, m || t)) out.push(m || t);
  }
  return out;
}
const fields = (b = {}, m = {}, t = {}, newer) => Object.fromEntries(entries(Object.entries(b), Object.entries(m), Object.entries(t), x => x[0],
  (x, y, z) => same(x, y) || (z && same(y, z)) ? x : z && same(x, z) ? y : newer ? x : y));
const latest = (a, b) => ((a && a.at) || 0) >= ((b && b.at) || 0) ? a || b : b;

// newer = this device's change is the later one. -> {v, asks} (v undefined: the record goes) or null: no rule, newest wins.
export function merge3(key, base, mine, theirs, newer = true) {
  const asks = [];
  mine ??= undefined; theirs ??= undefined;
  if (chapter(key)) {
    if (!base && (!mine || !theirs)) return { v: mine || theirs, asks };
    const m = mine || {}, t = theirs || {}, b = base || {}, st = mergeStrokes(b.s, m.strokes, t.strokes);
    if (st.mine.length) {
      const [w, l] = newer ? [st.mine, st.theirs] : [st.theirs, st.mine];
      st.out.push(...w); asks.push({ kind: 'ink', shown: w.map(strokeHash), other: l, diff: [] });
    }
    const v = { ...t, ...m, updated: Math.max(m.updated || 0, t.updated || 0), strokes: st.out };
    for (const [l, kind] of Object.entries(LISTS)) { v[l] = mergeList(kind, b[l], m[l], t[l], newer, asks); if (l === 'imgs' && !v.imgs.length) delete v.imgs; }
    const mx = m.extra || 0, tx = t.extra || 0, x = base && mx === b.x ? tx : base && tx === b.x ? mx : Math.max(mx, tx);
    if (x) v.extra = x; else delete v.extra;
    return { v: v.strokes.length || v.texts.length || v.notes.length || v.imgs || v.extra ? v : undefined, asks };
  }
  if (sermon(key)) {
    if (!mine || !theirs) { const x = mine || theirs; return { v: x && (!base || changed('sermon', base, x)) ? x : undefined, asks }; }
    const r = mergeItem('sermon', base, mine, theirs, newer);
    if (r.other) asks.push({ kind: 'sermon', ref: mine.id, other: r.other, diff: r.diff });
    r.shown.updated = Math.max(mine.updated || 0, theirs.updated || 0) + 1;      // an open sermon sees that it changed
    return { v: r.shown, asks };
  }
  if (key.startsWith('_ask/')) {                                   // questions waiting: answered on either device = gone
    const items = entries(base && base.items, mine && mine.items, theirs && theirs.items, x => x.id, a => a);
    return { v: items.length ? { ...(theirs || mine), items } : undefined, asks };
  }
  if (!['_notebooks', '_marks', '_tags', '_layouts'].includes(key)) return null;
  if (!mine || !theirs) return { v: mine || theirs, asks };
  if (key === '_notebooks') {
    const noUse = ({ used, ...n }) => n;
    return { v: entries(base, mine, theirs, n => n.id, (m, t, b) => ({ ...fields(b && noUse(b), noUse(m), noUse(t), newer), ...(m.used || t.used ? { used: Math.max(m.used || 0, t.used || 0) } : {}) }), (a, b) => same(noUse(a), noUse(b))), asks };
  }
  if (key === '_layouts') return { v: entries(base, mine, theirs, l => l.id, latest), asks };
  if (key === '_tags') {
    const v = {}, b = base || {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const l = entries(b[k], mine[k], theirs[k], x => x, a => a).sort(); if (l.length) v[k] = l;
    }
    return { v, asks };
  }
  const b = base || {}, v = {
    bookmarks: entries(b.bookmarks, mine.bookmarks, theirs.bookmarks, m => `${m.b}.${m.c}.${m.v}`, (m, t, o) => o && same(m, o) ? t : m),
    ribbons: entries(b.ribbons, mine.ribbons, theirs.ribbons, r => r.name, latest),
    colors: fields(b.colors, mine.colors, theirs.colors, newer),
  };
  for (const k of ['palette', 'commFavs', 'trHide']) { const x = latest(mine[k], theirs[k]); if (x) v[k] = x; }   // settings: newest wins
  return { v, asks };
}
