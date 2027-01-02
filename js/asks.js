// Changes waiting for the user to pick (two devices changed the same thing, merge.js): one record per chapter or sermon,
// "_ask/<key>" = {k, items: [{id, kind, ref | shown, other, diff, at: [time shown, time other], by, here}]}.
// The version in use is in the record itself; `other` is the one set aside, so nothing is lost before the answer.
// They sync like everything else: answering on one device clears the question on all of them. No DOM (sync, tests).
import { hash, merge3, digest, strokeHash } from './merge.js';
import { getMeta, putMeta, deleteKeys, remoteBase } from './store.js';

export const ASK = '_ask/';
export const device = () => { let d = localStorage.getItem('ib.askDev'); if (!d) localStorage.setItem('ib.askDev', d = Math.random().toString(36).slice(2, 10)); return d; };
// at = [this device's time, the other's]; newer = this device's version is the one in use
export function withAsks(rec, key, asks, at, newer) {
  const items = (rec && rec.items) || [], add = asks.map(a => ({ ...a, id: hash([a.kind, a.ref || '', a.shown || '', a.other]), at: newer ? at : [at[1], at[0]], by: device(), here: newer }));
  return { k: key, items: items.concat(add.filter(a => !items.some(x => x.id === a.id))) };
}
export async function answered(key, id) {
  const rec = await getMeta(ASK + key); if (!rec) return;
  const items = rec.items.filter(x => x.id !== id);
  if (items.length) await putMeta(ASK + key, { ...rec, items }); else await deleteKeys([ASK + key]);
}
// An open page or sermon about to save over a record that sync changed since it was opened: merge instead (store.js).
export async function guarded(key, rec) {
  const base = remoteBase.get(key); if (!base) return rec;
  const now = await getMeta(key), r = merge3(key, base.d, rec, now, true);
  if (r.asks.length) await putMeta(ASK + key, withAsks(await getMeta(ASK + key), key, r.asks, [Date.now(), base.t], true));
  remoteBase.set(key, { d: digest(key, rec), t: base.t });         // the next save of the same open copy counts from here
  return r.v;
}

// The record after an answer: 'shown' keeps it as it is, 'other' swaps in the version set aside, 'both' adds it.
// gone = what was set aside or replaced (for the Trash), null when nothing was.
const LIST = { text: 'texts', note: 'notes', img: 'imgs' };
export function answer(rec, item, pick, newId) {
  const r = { strokes: [], texts: [], notes: [], ...(rec || {}) };
  if (item.kind === 'ink') {
    if (pick === 'shown') return { rec: r, gone: { strokes: item.other } };
    const was = new Set(item.shown), drop = pick === 'other' ? r.strokes.filter(s => was.has(strokeHash(s))) : [], have = new Set(r.strokes.map(strokeHash));
    return { rec: { ...r, strokes: r.strokes.filter(s => !drop.includes(s)).concat(item.other.filter(s => !have.has(strokeHash(s)))) }, gone: drop.length ? { strokes: drop } : null };
  }
  const l = LIST[item.kind], list = r[l] || [], i = list.findIndex(x => x.id === item.ref), cur = list[i];
  if (pick === 'shown') return { rec: r, gone: { [l]: [item.other] } };
  if (pick === 'both' && cur) {                                     // beside the first one, so both can be seen
    const o = { ...item.other, id: newId };
    if (item.other.x === cur.x && item.other.y === cur.y) o.y += 44;
    return { rec: { ...r, [l]: [...list, o] }, gone: null };
  }
  return { rec: { ...r, [l]: cur ? list.map((x, j) => j === i ? item.other : x) : [...list, item.other] }, gone: cur ? { [l]: [cur] } : null };
}
