// Saving: one IndexedDB record per chapter ("JHN.3" -> {v, updated, strokes, texts, notes}), plus "_" keys for other data.
import { LAYOUT, r1 } from './core.js';

let dbp;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('inkbible', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('ink');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idb(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('ink', mode), s = tx.objectStore('ink');
    const r = fn(s);
    tx.oncomplete = () => res(r && r.result);
    tx.onerror = () => rej(tx.error);
  });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// Sync (sync.js) listens here: every local write reports its keys, so they can be sent to the cloud.
export const writeHooks = [];
const wrote = keys => { for (const h of writeHooks) h(keys); };
// Writes from the cloud go through these, so they aren't reported back.
export const rawPut = (key, val) => idb('readwrite', s => s.put(val, key));
export const rawDelete = key => idb('readwrite', s => s.delete(key));

export const loadRecord = key => idb('readonly', s => s.get(key)).then(migrate);
export const saveRecord = (key, strokes, texts, notes = []) => idb('readwrite', s => (strokes.length || texts.length || notes.length)
  ? s.put({ v: LAYOUT, updated: Date.now(), strokes, texts, notes }, key)
  : s.delete(key)).then(r => (wrote([key]), r));

// Non-chapter data lives under keys starting with "_" (e.g. "_marks"), so backups include it.
export const getMeta = key => idb('readonly', s => s.get(key));
export const putMeta = (key, val) => idb('readwrite', s => s.put(val, key)).then(r => (wrote([key]), r));

export async function allRecords() {
  const all = {};
  await idb('readonly', s => {
    const r = s.openCursor();
    r.onsuccess = () => { const c = r.result; if (c) { all[c.key] = c.value; c.continue(); } };
    return null;
  });
  return all;
}
export const putRecords = recs => idb('readwrite', s => { for (const [k, v] of Object.entries(recs)) s.put(v, k); return null; }).then(() => wrote(Object.keys(recs)));

// Layout 1 had the text at x 50–650 and the margin at 690–1000; layout 2 has the margin at 0–320
// and the text at 360–960. Move each old item with whichever column its middle was in.
function migrate(rec) {
  if (!rec || rec.v === LAYOUT) return rec;
  const shiftFor = cx => cx < 670 ? 310 : -690;
  for (const s of rec.strokes || []) {
    const dx = shiftFor((s.bb[0] + s.bb[2]) / 2);
    for (let i = 0; i < s.p.length; i += 3) s.p[i] = r1(s.p[i] + dx);
    s.bb[0] += dx; s.bb[2] += dx;
  }
  for (const t of rec.texts || []) t.x += shiftFor(t.x + t.w / 2);
  rec.v = LAYOUT;
  return rec;
}
// Every record whose key starts with prefix (e.g. "_sermon/").
export const getPrefix = prefix => idb('readonly', s => s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')));
export const deleteKeys = keys => idb('readwrite', s => { for (const k of keys) s.delete(k); return null; }).then(() => wrote(keys));
