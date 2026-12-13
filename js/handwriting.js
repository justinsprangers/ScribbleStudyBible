// Handwriting search: your pen ink is read into text on this device (hwworker.js, TrOCR) and kept in IndexedDB
// "_hw/<record key>" = {sig, items: [{t, v, z, src, nid, bb}]} (t = text read, v = verse it's anchored to,
// src 'page' | 'note' | 'sermon', nid = sticky note id, bb = line box in saved page units). Device only: sync
// skips "_hw/". Opt-in (the model is ~63 MB, downloaded once). Reading runs in the background, a line at a time,
// whenever ink changed; search (search.js "Handwriting" tab) only looks at the stored text, so it's instant.
// Recognition is imperfect, so matching is forgiving (word starts, one or two letters off).
import { $, B, emit, on, ask } from './core.js';
import { idb, getPrefix, allRecords } from './store.js';

const KEY = k => '_hw/' + k;
let worker, wn = 0, index = null, running = false, again = false, progress = { done: 0, total: 0 }, err = '';
export const hwEnabled = () => localStorage.getItem('ib.hw') === '1';
export const hwState = () => ({ running, ...progress, err, lines: index ? [...index.values()].reduce((n, r) => n + r.items.length, 0) : 0 });

function call(msg, onProgress) {
  worker ||= new Worker(new URL('./hwworker.js', import.meta.url), { type: 'module' });
  return new Promise((res, rej) => {
    const id = ++wn;
    const h = e => {
      if (e.data.id !== id) return;
      if (e.data.progress != null) { onProgress && onProgress(e.data.progress); return; }
      worker.removeEventListener('message', h);
      e.data.error ? rej(new Error(e.data.error)) : res(e.data);
    };
    worker.addEventListener('message', h);
    worker.postMessage({ ...msg, id });
  });
}

// ---- ink -> lines. Pen strokes only (highlights aren't writing). Strokes that overlap vertically and sit close
// side by side in the same column make one line; underlines, circles and long arrows are left out.
export function lineGroups(strokes) {
  const pen = strokes.filter(s => s.t !== 'hl' && s.p && s.p.length >= 3 && s.bb).filter(s => {
    const w = s.bb[2] - s.bb[0], h = s.bb[3] - s.bb[1];
    return !(h < 10 && w > 90) && h < 140 && !(w > 500);       // underline / tall shape / long line
  });
  pen.sort((a, b) => a.bb[0] - b.bb[0]);
  const lines = [];
  for (const s of pen) {
    const cy = (s.bb[1] + s.bb[3]) / 2, z = s.z || 't';
    let best = null;
    for (const L of lines) {
      if (L.z !== z) continue;
      const gap = s.bb[0] - L.bb[2], lh = Math.max(16, L.bb[3] - L.bb[1]);
      if (gap > 90 || s.bb[2] < L.bb[0] - 20) continue;
      if (cy < L.bb[1] - lh * 0.35 || cy > L.bb[3] + lh * 0.35) continue;
      best = L; break;
    }
    if (!best) { best = { z, strokes: [], bb: [...s.bb], v: s.a ? s.a.v : null, a: s.a || null }; lines.push(best); }
    best.strokes.push(s);
    best.bb = [Math.min(best.bb[0], s.bb[0]), Math.min(best.bb[1], s.bb[1]), Math.max(best.bb[2], s.bb[2]), Math.max(best.bb[3], s.bb[3])];
  }
  // Something worth reading: a few strokes or a long enough path (not a lone tick or dot).
  return lines.filter(L => L.strokes.reduce((n, s) => n + s.p.length / 3, 0) >= 12 && L.bb[2] - L.bb[0] >= 18);
}

// What to read in one stored record: page ink, each sticky note's handwriting, or a sermon page's.
function units(key, rec) {
  const out = [];
  if (key.startsWith('_sermon/')) {
    for (const L of lineGroups(rec.s || [])) out.push({ ...L, src: 'sermon' });
  } else {
    for (const L of lineGroups(rec.strokes || [])) out.push({ ...L, src: 'page' });
    for (const n of rec.notes || []) for (const L of lineGroups(n.s || [])) out.push({ ...L, src: 'note', nid: n.id, v: n.a ? n.a.v : null });
  }
  return out;
}
const isTarget = k => k.startsWith('_sermon/') || (!k.startsWith('_') && /(^|\/)[1-3A-Z]{3}\.\d+$/.test(k));
// Changes when the ink changes (cheap: counts and corners, not every point).
function sig(rec) {
  let h = 0;
  const add = n => { h = (h * 31 + Math.round(n)) | 0; };
  const take = list => { add(list.length); for (const s of list) { add(s.p.length); if (s.bb) s.bb.forEach(add); } };
  take(rec.strokes || rec.s || []);
  for (const n of rec.notes || []) take(n.s || []);
  return h;
}

async function loadIndex() {
  if (index) return index;
  index = new Map();
  for (const r of (await getPrefix('_hw/')) || []) if (r && r.key) index.set(r.key, r);
  return index;
}

// Read whatever changed since last time. Safe to call often: one run at a time, later calls queue one more.
export async function hwRun() {
  if (!hwEnabled()) return;
  if (running) { again = true; return; }
  running = true; err = ''; emit('hw');
  try {
    await loadIndex();
    await call({ cmd: 'load' }, p => { progress = { done: 0, total: 0, download: p }; emit('hw'); });
    progress = { done: 0, total: 0 };
    const all = await allRecords(), todo = [];
    for (const [k, rec] of Object.entries(all)) {
      if (!isTarget(k) || !rec) continue;
      const s = sig(rec), have = index.get(k);
      if (!have || have.sig !== s) todo.push([k, rec, s]);
    }
    for (const k of [...index.keys()]) if (!(k in all)) { index.delete(k); await idb('readwrite', st => st.delete(KEY(k))); }
    progress.total = todo.reduce((n, [k, rec]) => n + units(k, rec).length, 0);
    emit('hw');
    for (const [k, rec, s] of todo) {
      const us = units(k, rec), items = [];
      for (let i = 0; i < us.length; i += 4) {                 // a few lines per message: progress stays live
        const part = us.slice(i, i + 4);
        const { out } = await call({ cmd: 'read', lines: part.map(L => L.strokes.map(st => st.p)) });
        part.forEach((L, j) => { if (out[j]) items.push({ t: out[j], v: L.v, a: L.a, z: L.z, src: L.src, nid: L.nid, bb: L.bb.map(Math.round) }); });
        progress.done += part.length; emit('hw');
      }
      const r = { key: k, sig: s, items };
      index.set(k, r);
      await idb('readwrite', st => st.put(r, KEY(k)));
    }
  } catch (e) { err = e.message || String(e); }
  running = false; progress = { done: 0, total: 0 }; emit('hw');
  if (again) { again = false; setTimeout(hwRun, 2000); }
}

export function hwTurnOn() { localStorage.setItem('ib.hw', '1'); hwRun(); }
async function hwTurnOff() {
  localStorage.removeItem('ib.hw');
  const keys = [...(await loadIndex()).keys()];
  index = new Map();
  await idb('readwrite', st => { for (const k of keys) st.delete(KEY(k)); return null; });
  emit('hw');
}

// Settings: the switch and a status line.
const box = $('#hwSearch'), line = $('#hwLine');
function settingsUI() {
  if (!box) return;                                  // test.html loads this module without the app page
  box.checked = hwEnabled();
  const s = hwState();
  line.hidden = !hwEnabled();
  line.textContent = s.err ? `Ink search couldn't run: ${s.err}` : s.download != null ? `Downloading the handwriting model… ${s.download}%`
    : s.running ? `Reading your handwriting… ${s.done} of ${s.total} lines` : `${s.lines} line${s.lines === 1 ? '' : 's'} of your handwriting read.`;
}
if (box) box.onchange = async () => {
  if (box.checked) hwTurnOn();
  else if (await ask('Turn off ink search? What has been read so far is removed from this device (your ink itself stays).', { ok: 'Turn off' })) await hwTurnOff();
  else box.checked = true;
  settingsUI();
};
on('hw', settingsUI);
if (hwEnabled()) loadIndex().then(settingsUI);

// ---- search
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
function near(a, b) {                       // edit distance <= 1 (short words) or 2 (long), early exit
  const max = b.length >= 7 ? 2 : b.length >= 4 ? 1 : 0;
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); low = Math.min(low, cur[j]); }
    if (low > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}
const wordHit = (w, q) => w === q || (q.length >= 3 && w.startsWith(q)) || near(w, q);

// -> [{key, b, c, nb, sermon, item, exact, close}], best first. Scope filter by book index (b) is optional.
// minor: words to ignore for close matches (search.js passes its pronoun / small-word list). A line with every word
// counts; so does a close match: most of the important words (at least 2, and 60%), since one handwritten line often
// holds only part of a phrase and the wording differs from the query.
export async function hwSearch(q, inScope = () => true, minor = new Set()) {
  await loadIndex();
  const terms = norm(q), key = terms.filter(w => !minor.has(w));
  if (!terms.length) return [];
  const need = Math.max(2, Math.ceil(key.length * 0.6));
  const res = [];
  for (const r of index.values()) {
    const m = r.key.match(/^(?:(.+)\/)?([1-3A-Z]{3})\.(\d+)$/);
    const sermon = r.key.startsWith('_sermon/');
    let b = -1, c = -1, nb = 'main';
    if (m) { b = B.findIndex(x => x.code === m[2]); c = +m[3] - 1; nb = m[1] || 'main'; if (b < 0 || !inScope(b)) continue; }
    else if (!sermon) continue;
    for (const item of r.items) {
      const ws = norm(item.t);
      const all = terms.every(q => ws.some(w => wordHit(w, q)));
      const hits = all ? key.length : key.filter(q => ws.some(w => wordHit(w, q))).length;
      if (!all && (key.length < 2 || hits < need)) continue;
      const exact = all && terms.every(q => ws.includes(q));
      res.push({ key: r.key, b, c, nb, sermon: sermon ? r.key.slice(8) : null, item, exact, close: !all, score: hits / Math.max(1, key.length) });
    }
  }
  return res.sort((a, b) => (a.close - b.close) || (b.exact - a.exact) || (b.score - a.score) || (a.b - b.b) || (a.c - b.c) || ((a.item.v || 0) - (b.item.v || 0)));
}

// Background triggers: start-up, after ink is saved (quietly, a while after you stop writing), after sync.
let t;
const soon = (ms = 20000) => { if (!hwEnabled()) return; clearTimeout(t); t = setTimeout(hwRun, ms); };
on('dirty', () => soon());
on('synced', () => soon(5000));
on('sermons', () => soon());
if (hwEnabled()) soon(8000);
