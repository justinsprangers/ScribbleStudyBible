// Whole commentaries kept on this device (Settings → Bibles & keys → Commentaries offline). They are public domain (Tyndale:
// CC BY-SA) and bible.helloao.org lets anyone store them for good, so nothing expires. One request brings a whole
// commentary; each book is kept compressed (about a third of the size) in a database of its own, so it never gets into
// backups or sync. commentary.js reads from here before asking online.
import { $, esc, on } from './core.js';
import { marks } from './marks.js';
import { ORDER, commById } from './commlist.js';

const API = 'https://bible.helloao.org/api/c';
// Size of each download in MB (January 2027), to show before and during it.
const MB = { 'matthew-henry': 33, 'jamieson-fausset-brown': 12, 'adam-clarke': 21, 'john-gill': 47, barnes: 15, 'john-calvin': 47, 'keil-delitzsch': 24,
  tyndale: 6, pnt: 2, family: 2, burkitt: 6, abbott: 1, geneva: 5, scofield: 1, dtn: 1, tfg: 3, catena: 6, lightfoot: 2, luther: 11 };

// ---- database: "tyndale/GEN" -> {gz, data} (that book's chapters), "tyndale/_" -> {t, size} once all of it is here
let dbp;
const db = () => dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open('scribble-commentaries', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('books');
  r.onsuccess = () => res(r.result);
  r.onerror = () => { dbp = null; rej(r.error); };
});
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('books', mode), r = fn(t.objectStore('books'));
    t.oncomplete = () => res(r && r.result);
    t.onerror = t.onabort = () => rej(t.error || new Error('not saved'));
  });
}
const range = id => IDBKeyRange.bound(id + '/', id + '/\uffff');
const through = (data, stream) => new Response(new Blob([data]).stream().pipeThrough(stream));
async function squeeze(text) {
  return window.CompressionStream ? { gz: true, data: await through(text, new CompressionStream('gzip')).arrayBuffer() } : { gz: false, data: text };
}
const open = async r => JSON.parse(r.gz ? await through(r.data, new DecompressionStream('gzip')).text() : r.data);

// The same shape as texts/comm (build_commentary.py): per book a list of chapters, {v: {verse: text}, i: introduction} or null.
export function booksOf(complete) {
  const out = {};
  for (const b of complete.books || []) {
    const list = [];
    for (const { chapter: d } of b.chapters || []) {
      const v = {}, i = (d.introduction || '').trim();
      for (const x of d.content || []) if (x.type === 'verse') {
        const t = (x.content || []).map(p => typeof p === 'string' ? p : p.text || '').join('').replace(/\r/g, '').trim();
        if (t) v[x.number] = t;
      }
      if (Object.keys(v).length || i) list[d.number - 1] = { v, ...(i ? { i } : {}) };
    }
    if (list.length) out[b.id] = Array.from(list, c => c || null);
  }
  return out;
}

let ready = null;                                 // id -> {t, size} of the ones that are all here
const loadReady = () => ready ||= tx('readonly', s => s.getAllKeys()).then(async keys => {
  const m = new Map();
  for (const k of keys) if (k.endsWith('/_')) m.set(k.slice(0, -2), await tx('readonly', s => s.get(k)));
  for (const id of new Set(keys.map(k => k.split('/')[0]))) if (!m.has(id) && !jobs[id]) await tx('readwrite', s => s.delete(range(id)));   // cut off halfway
  return m;
}).catch(() => { ready = null; return new Map(); });

// One book of a downloaded commentary: a list of chapters, null (no notes on this book), or undefined (not downloaded).
export async function savedBook(id, code) {
  if (!(await loadReady()).has(id)) return undefined;
  try { const r = await tx('readonly', s => s.get(`${id}/${code}`)); return r ? await open(r) : null; } catch (e) { return undefined; }
}

// ---- download, one at a time
const jobs = {}, notes = {};                      // jobs: id -> {got (MB), saving, ctl, stop, running}
let queue = Promise.resolve();
function start(id) {
  if (jobs[id]) return;
  const job = jobs[id] = { got: 0, ctl: new AbortController(), stop: false };
  notes[id] = ''; render();
  queue = queue.then(() => job.stop ? null : job.running = run(id, job)).catch(e => { if (!job.stop) notes[id] = e.message; })
    .then(() => { if (jobs[id] === job) delete jobs[id]; render(); });
}
async function run(id, job) {
  if ((await loadReady()).has(id)) return;
  const lost = () => new Error(navigator.onLine ? 'The download was interrupted. Tap Download to try again.' : 'You’re offline. Tap Download when you’re back online.');
  let all;
  {
    const r = await fetch(`${API}/${id}/complete.json`, { cache: 'no-store', signal: job.ctl.signal }).catch(() => null);
    if (!r || !r.ok || !r.body) throw lost();
    const parts = [], rd = r.body.getReader();
    let bytes = 0;
    try {
      for (let x; !(x = await rd.read()).done;) { parts.push(x.value); bytes += x.value.length; const mb = Math.floor(bytes / 1e6); if (mb !== job.got) { job.got = mb; progress(id); } }
      job.saving = true; progress(id);
      all = booksOf(JSON.parse(await new Blob(parts).text()));
    } catch (e) { throw lost(); }
  }
  if (!Object.keys(all).length) throw lost();
  let size = 0;
  try {
    for (const code of Object.keys(all)) {
      const r = await squeeze(JSON.stringify(all[code]));
      if (job.stop) return;
      size += r.gz ? r.data.byteLength : r.data.length;
      await tx('readwrite', s => s.put(r, `${id}/${code}`));
      delete all[code];
    }
    const meta = { t: Date.now(), size };
    await tx('readwrite', s => s.put(meta, id + '/_'));
    (await loadReady()).set(id, meta);
  } catch (e) {
    await tx('readwrite', s => s.delete(range(id))).catch(() => {});
    throw new Error('There isn’t enough space on this device.');
  }
}
async function remove(id) {
  notes[id] = '';
  const job = jobs[id]; delete jobs[id];
  if (job) { job.stop = true; job.ctl.abort(); await Promise.resolve(job.running).catch(() => {}); }
  (await loadReady()).delete(id);
  await tx('readwrite', s => s.delete(range(id)));
  render();
}

// ---- Settings
const mb = n => n < 1e6 ? 'under 1 MB' : Math.round(n / 1e6) + ' MB';
const line = (id, got) => {
  const j = jobs[id];
  return (got ? `Ready offline · ${mb(got.size)}` : !j ? `${MB[id]} MB to download` : j.saving ? 'Saving…' : j.running ? `Downloading… ${Math.min(j.got, MB[id])} of ${MB[id]} MB` : 'Waiting…') + (notes[id] ? '. ' + esc(notes[id]) : '');
};
function progress(id) { const el = $(`#offComm [data-line="${id}"]`); if (el) el.innerHTML = line(id, null); }
let drawing = 0;
async function render() {
  const box = $('#offComm'); if (!box || $('#menu').hidden) return;
  const my = ++drawing, have = await loadReady();
  if (my !== drawing) return;
  const favs = ((marks.commFavs && marks.commFavs.ids) || []).filter(commById).filter(id => ORDER.includes(id)), todo = favs.filter(id => !have.has(id) && !jobs[id]);
  const row = id => { const c = commById(id), on = have.has(id) || jobs[id]; return `<div class="set-row offrow"><span><b>${esc(c.name)}</b><small data-line="${id}">${line(id, have.get(id))}</small></span><span class="offb">` +
    (on ? `<button data-cm-rm="${id}" aria-label="${jobs[id] ? 'Stop downloading' : 'Remove the offline'} ${esc(c.name)}">${jobs[id] ? 'Stop' : 'Remove'}</button>` : `<button data-cm-get="${id}" aria-label="Download ${esc(c.name)} for offline">Download</button>`) + '</span></div>'; };
  const more = box.querySelector('details'), isOpen = more && more.open, size = [...have.values()].reduce((n, x) => n + x.size, 0);
  const rest = ORDER.filter(id => !favs.includes(id)), busy = rest.some(id => jobs[id]);
  box.innerHTML = favs.map(row).join('') + (todo.length > 1 ? `<button class="add" id="cmFavs">Download my ${todo.length} favorites (${todo.reduce((n, id) => n + MB[id], 0)} MB)</button>` : '') +
    `<details${isOpen || busy ? ' open' : ''}><summary>${favs.length ? 'Other commentaries' : 'All commentaries'} (${rest.length})</summary>${rest.map(row).join('')}</details>` +
    `<p class="fine">${have.size ? `${have.size} saved, ${mb(size)} on this device. ` : ''}They don’t expire.${favs.length ? '' : ' Star your favorites (☆) in the Commentary tab to see them first here.'}</p>`;
  box.querySelectorAll('[data-cm-get]').forEach(b => b.onclick = () => start(b.dataset.cmGet));
  box.querySelectorAll('[data-cm-rm]').forEach(b => b.onclick = () => remove(b.dataset.cmRm));
  if ($('#cmFavs')) $('#cmFavs').onclick = () => todo.forEach(start);
}
if ($('#offComm')) {
  new MutationObserver(render).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
  on('marks', render);
}
