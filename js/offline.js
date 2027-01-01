// Offline copies of the NIV, CSB and NKJV (Settings → Bibles & keys). API.Bible allows text to be stored if it is
// refreshed at least every 30 days, so every part carries the time API.Bible sent it (X-Fetched from the key server,
// worker.js /pack): past 30 days it is deleted and never shown. Parts are refreshed from day 23, whenever the app is
// open online. YouVersion and ESV text must never be stored like this (their terms): the NIV here is API.Bible's.
// These are the three copyrighted Bibles of the shared API.Bible plan: keep in step with BIBLES in worker.js.
// Kept in a database of its own, so it never gets into backups, daily copies or sync. Per device:
//   ib.offline {id: 1} = Bibles you want offline     ib.offChk = last refresh check     ib.fumsQ = views to report
import { $, B, esc } from './core.js';
import { SHARED } from './apibible.js';

export const OFFLINE = {
  niv: { name: 'NIV', bibleId: '78a9f6124f344018-01' },
  csb: { name: 'CSB', bibleId: 'a556c5305ee15c3f-01' },
  nkjv: { name: 'NKJV', bibleId: '63097d2a0a2f7db3-01' },
};
const DAY = 864e5, PACK = 10;
export const LIFE = 30 * DAY, RENEW = 23 * DAY;
export const expired = (t, now = Date.now()) => !(t > 0) || now - t >= LIFE;
// Every part of a Bible: "GEN.0" = Genesis 1-10, "GEN.1" = 11-20...
const PARTS = B.flatMap(b => Array.from({ length: Math.ceil(b.ch.length / PACK) }, (_, n) => `${b.code}.${n}`));

// ---- database: "niv/GEN.0" -> {t, text: the API.Bible replies joined by \x1e}
let dbp;
const db = () => dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open('scribble-bibles', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('parts');
  r.onsuccess = () => res(r.result);
  r.onerror = () => { dbp = null; rej(r.error); };
});
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('parts', mode), r = fn(t.objectStore('parts'));
    t.oncomplete = () => res(r && r.result);
    t.onerror = t.onabort = () => rej(t.error || new Error('not saved'));
  });
}
const range = id => IDBKeyRange.bound(id + '/', id + '/\uffff');
// {part: time} of what is here for one Bible; expired parts are deleted on the way.
async function have(id) {
  const out = {}, old = [];
  await tx('readonly', s => {
    const c = s.openCursor(range(id));
    c.onsuccess = () => { const k = c.result; if (!k) return; expired(k.value.t) ? old.push(k.key) : out[k.key.slice(id.length + 1)] = k.value.t; k.continue(); };
  });
  if (old.length) await tx('readwrite', s => { for (const k of old) s.delete(k); });
  return out;
}

const wanted = () => { try { return JSON.parse(localStorage.getItem('ib.offline') || '{}'); } catch (e) { return {}; } };
const want = (id, on) => { const w = wanted(); if (on) w[id] = 1; else delete w[id]; localStorage.setItem('ib.offline', JSON.stringify(w)); };
const idOf = bibleId => Object.keys(OFFLINE).find(k => OFFLINE[k].bibleId === bibleId);
export const offerable = bibleId => !!idOf(bibleId);
export const wantsOffline = id => !!wanted()[id];

// One chapter from the offline copy: the API.Bible reply, or null (not downloaded, or too old).
export async function offlineChapter(bibleId, b, c) {
  const id = idOf(bibleId);
  if (!id || !wantsOffline(id)) return null;
  try {
    const part = Math.floor(c / PACK), r = await tx('readonly', s => s.get(`${id}/${B[b].code}.${part}`));
    return r && !expired(r.t) ? JSON.parse(r.text.split('\x1e')[c - part * PACK]) : null;
  } catch (e) { return null; }
}

// ---- download and refresh. One Bible at a time, in order; stopping keeps what's here and carries on from there.
const jobs = {};                                  // id -> {done, total, stop}
let queue = Promise.resolve();
const wait = ms => new Promise(r => setTimeout(r, ms));
function fill(id, quiet) {
  if (jobs[id]) return;
  const job = jobs[id] = { done: 0, total: 0, stop: false, quiet };
  notes[id] = '';
  render();
  queue = queue.then(() => job.stop ? null : job.running = run(id, job)).catch(e => { if (!quiet && !job.stop) notes[id] = e.message; }).then(() => { if (jobs[id] === job) delete jobs[id]; render(); });
}
async function run(id, job) {
  const got = await have(id), todo = PARTS.filter(p => !got[p] || Date.now() - got[p] >= RENEW);
  job.total = todo.length;
  let missed = 0;
  for (const p of todo) {
    if (job.stop) return;
    if (!navigator.onLine) throw new Error('You went offline. Tap Continue when you’re back online.');
    let r;
    for (let n = 0; n < 3; n++) {
      r = await fetch(`${SHARED}/pack/${OFFLINE[id].bibleId}/${p}`, { cache: 'no-store' }).catch(() => null);
      if (r && (r.ok || r.status < 500)) break;
      await wait(1000 * (n + 1));
    }
    if (r && r.status === 404) throw new Error('Downloads aren’t available from the server yet.');
    if (r && r.status === 429) throw new Error('This month’s downloads are used up. What’s saved still works; tap Continue next month.');
    const t = r && r.ok ? +r.headers.get('X-Fetched') : 0;
    if (expired(t)) { if (++missed >= 3) throw new Error('The download was interrupted. Tap Continue to pick up where it stopped.'); continue; }
    const text = await r.text();
    if (job.stop) return;                         // removed while this part was on its way
    await tx('readwrite', s => s.put({ t, text }, `${id}/${p}`)).catch(() => { throw new Error('There isn’t enough space on this device.'); });
    job.done++; render();
  }
  if (missed) throw new Error('A few chapters couldn’t be saved. Tap Continue to try them again.');
}
async function remove(id) {
  want(id, false); notes[id] = '';
  const job = jobs[id]; delete jobs[id];
  if (job) { job.stop = true; await Promise.resolve(job.running).catch(() => {}); }   // let the part being saved finish first
  if (!wantsOffline(id)) await tx('readwrite', s => s.delete(range(id)));
  render();
}

// At start, when coming back online, and every few hours: drop what expired or was withdrawn, renew what is due.
async function check() {
  for (const id of Object.keys(wanted())) if (!OFFLINE[id]) await remove(id);   // no longer in the plan (the NLT, January 2027)
  const ids = Object.keys(wanted());
  if (!ids.length) return;
  for (const id of ids) await have(id);           // deletes expired parts, also offline
  if (!navigator.onLine || Date.now() - (+localStorage.getItem('ib.offChk') || 0) < DAY / 2) return;
  const u = await fetch(SHARED + '/usage', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  if (!u || !Array.isArray(u.offline)) return;
  localStorage.setItem('ib.offChk', Date.now());
  for (const id of ids) {
    if (!u.offline.includes(OFFLINE[id].bibleId)) { await remove(id); notes[id] = 'No longer available offline.'; render(); continue; }
    const got = await have(id), stale = Object.keys(got).filter(p => got[p] <= u.staleBefore);
    if (stale.length) await tx('readwrite', s => { for (const p of stale) s.delete(`${id}/${p}`); });
    if (PARTS.some(p => !got[p] || stale.includes(p) || Date.now() - got[p] >= RENEW)) fill(id, true);
  }
}

// ---- Settings
const notes = {};
const day = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
let drawing = 0;
async function render() {
  const box = $('#offBox'); if (!box || $('#menu').hidden) return;
  const my = ++drawing, rows = [];
  for (const [id, o] of Object.entries(OFFLINE)) {
    const on = wantsOffline(id), j = jobs[id], got = on ? await have(id).catch(() => ({})) : {}, times = Object.values(got), full = times.length === PARTS.length;
    const pct = Math.floor(100 * times.length / PARTS.length), until = full ? day(Math.min(...times) + LIFE) : '';
    const line = !on ? 'About 12 MB' : j && !full ? `Downloading… ${pct}%` : j ? 'Refreshing…' : full ? `Ready offline until ${until}` : times.length ? `${pct}% saved` : 'Nothing saved right now';
    rows.push(`<div class="set-row offrow"><span><b>${o.name}</b><small role="status">${line}${notes[id] ? '. ' + esc(notes[id]) : ''}</small></span><span class="offb">${!on ? `<button data-off-get="${id}" aria-label="Download ${o.name} for offline">Download</button>`
      : (!j && !full ? `<button data-off-get="${id}" aria-label="Continue downloading ${o.name}">Continue</button>` : '') + `<button data-off-rm="${id}" aria-label="Remove the offline ${o.name}">Remove</button>`}</span></div>`);
  }
  if (my !== drawing) return;
  box.innerHTML = rows.join('');
  box.querySelectorAll('[data-off-get]').forEach(b => b.onclick = () => { want(b.dataset.offGet, true); fill(b.dataset.offGet); });
  box.querySelectorAll('[data-off-rm]').forEach(b => b.onclick = () => remove(b.dataset.offRm));
}
if ($('#offBox')) {
  new MutationObserver(render).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
  setTimeout(check, 15000);
  setInterval(check, DAY / 4);
  addEventListener('online', () => setTimeout(check, 3000));
}
