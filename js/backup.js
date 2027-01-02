// Automatic backups.
//  1. Snapshots on this device: once a day (when anything changed) a full copy of your notes goes into a separate
//     IndexedDB database "scribble-backups" (store "snap", key = date, value {at, n, size, data}). Kept: the last
//     7 days, one a week for 6 weeks, one a month for 6 months. Restore from Settings (it snapshots first).
//     Guards against mistakes, bad merges and broken records. Not against clearing the browser's site data:
//  2. Backup files: on browsers that allow it (desktop Chrome/Edge), pick a folder once and a dated file is written
//     there every day (the newest 14 kept). Elsewhere (phones/tablets), a reminder offers a backup file download
//     when the last one is over 14 days old. Files are the same format as Export, so Import restores them.
// Device-only keys (handwriting index, trash, sync bookmarks, old BibleNotes copy) are left out of both.
import { $, ask, toast, esc } from './core.js';
import { allRecords, putRecords, deleteKeys } from './store.js';

const DAY = 864e5, FILE_DAYS = 14, KEEP_FILES = 14;
const skip = k => k.startsWith('_hw/') || k.startsWith('_trash/') || k.startsWith('_sync') || k === '_bnotes';
const today = () => new Date().toISOString().slice(0, 10);

let bdb;
const open = () => bdb ||= new Promise((res, rej) => {
  const r = indexedDB.open('scribble-backups', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('snap'); r.result.createObjectStore('meta'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function run(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode), s = tx.objectStore(store), r = fn(s);
    tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error);
  });
}
const getMeta = k => run('meta', 'readonly', s => s.get(k));
const setMeta = (k, v) => run('meta', 'readwrite', s => s.put(v, k));

async function userData() {
  const { saveAll } = await import('./viewer.js');
  await saveAll();
  const all = await allRecords();
  for (const k of Object.keys(all)) if (skip(k)) delete all[k];
  return all;
}
const fileJSON = data => JSON.stringify({ app: 'Scribble', exported: new Date().toISOString(), chapters: data });

// ---- snapshots
export async function listSnaps() {
  const out = [];
  await run('snap', 'readonly', s => {
    const c = s.openCursor();
    c.onsuccess = () => { const r = c.result; if (r) { out.push({ id: r.key, at: r.value.at, n: r.value.n, size: r.value.size, note: r.value.note }); r.continue(); } };
    return null;
  });
  return out.sort((a, b) => b.at - a.at);
}
export async function snapshot(note = '', id = today()) {
  const data = await userData(), json = JSON.stringify(data), n = Object.keys(data).length;
  if (!n) return null;
  if (!note && hash(json) === (await getMeta('lastHash'))) return null;     // nothing changed since the last copy
  await run('snap', 'readwrite', s => s.put({ at: Date.now(), n, size: json.length, note, data }, id));
  if (!note) await setMeta('lastHash', hash(json));
  await prune();
  return n;
}
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ':' + s.length; }
// Keep 7 newest daily, newest per week for 6 weeks, newest per month for 6 months; restore points ("pre-…") 30 days.
async function prune() {
  const snaps = await listSnaps(), keep = new Set(), now = Date.now();
  const daily = snaps.filter(s => !s.note);
  daily.slice(0, 7).forEach(s => keep.add(s.id));
  const seen = new Set();
  for (const s of daily) {
    const age = (now - s.at) / DAY, d = new Date(s.at);
    const wk = 'w' + Math.floor(s.at / (7 * DAY)), mo = 'm' + d.getFullYear() + '-' + d.getMonth();
    if (age <= 42 && !seen.has(wk)) { seen.add(wk); keep.add(s.id); }
    if (age <= 183 && !seen.has(mo)) { seen.add(mo); keep.add(s.id); }
  }
  snaps.filter(s => s.note && now - s.at < 30 * DAY).forEach(s => keep.add(s.id));
  const drop = snaps.filter(s => !keep.has(s.id)).map(s => s.id);
  if (drop.length) await run('snap', 'readwrite', s => { for (const k of drop) s.delete(k); return null; });
}
export async function restoreSnap(id) {
  const snap = await run('snap', 'readonly', s => s.get(id));
  if (!snap) return;
  const when = new Date(snap.at).toLocaleString();
  if (!(await ask(`Restore your notes to how they were on ${when}? Everything now is saved as a restore point first, so you can undo this from the same list.`, { ok: 'Restore' }))) return;
  await snapshot('Before restoring ' + new Date(snap.at).toLocaleDateString(), 'pre-' + new Date().toISOString().slice(0, 16));
  const now = await allRecords();
  const gone = Object.keys(now).filter(k => !skip(k) && !(k in snap.data));
  const { closeNote } = await import('./notes.js');
  closeNote();
  if (gone.length) await deleteKeys(gone);
  await putRecords(snap.data);
  await reloadApp();
  toast(`Restored ${snap.n} item(s) from ${when}`);
}
async function reloadApp() {
  const [{ loadMarks }, { loadNotebooks }, { setMode }, { st }] = await Promise.all([import('./marks.js'), import('./notebooks.js'), import('./viewer.js'), import('./core.js')]);
  await loadMarks(); await loadNotebooks(); await (await import('./tags.js')).loadTags(); setMode(st.mode);
}
export async function downloadSnap(id) {
  const snap = await run('snap', 'readonly', s => s.get(id));
  if (snap) download(fileJSON(snap.data), `Scribble notes ${new Date(snap.at).toISOString().slice(0, 10)}.json`);
}
function download(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- backup files
export const canFolder = () => 'showDirectoryPicker' in window && !window.SCRIBBLE_TEST;   // the test site must not write over real backup files
export async function pickFolder() {
  const dir = await showDirectoryPicker({ id: 'scribble-backups', mode: 'readwrite', startIn: 'documents' });
  await setMeta('dir', dir);
  await writeFile(true);
}
export async function forgetFolder() { await setMeta('dir', null); }
// Write today's file into the chosen folder. Browsers may ask again for permission after a restart; that needs a
// tap, so without one we only report "needs permission" and Settings shows a button.
async function writeFile(gesture = false) {
  const dir = await getMeta('dir');
  if (!dir) return 'none';
  let p = await dir.queryPermission({ mode: 'readwrite' });
  if (p !== 'granted' && gesture) p = await dir.requestPermission({ mode: 'readwrite' });
  if (p !== 'granted') return 'permission';
  const name = `Scribble backup ${today()}.json`;
  const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();
  await w.write(fileJSON(await userData())); await w.close();
  const files = [];
  for await (const [n, h] of dir.entries()) if (h.kind === 'file' && /^Scribble backup \d{4}-\d\d-\d\d\.json$/.test(n)) files.push(n);
  files.sort().reverse();
  for (const n of files.slice(KEEP_FILES)) await dir.removeEntry(n).catch(() => {});
  await setMeta('lastFile', Date.now());
  return 'ok';
}
export async function noteExported() { await setMeta('lastFile', Date.now()); }
export async function downloadNow() { download(fileJSON(await userData()), `Scribble notes ${today()}.json`); await noteExported(); }

// ---- daily run
let busy = false;
export async function daily() {
  if (busy) return; busy = true;
  try {
    if ((await getMeta('snapDay')) !== today()) { await snapshot(); await setMeta('snapDay', today()); }
    const state = await writeFile().catch(e => 'error: ' + e.message);
    backupState.file = state;
    if (state === 'none') await maybeRemind();
  } catch (e) { backupState.err = e.message || String(e); }
  busy = false;
  renderSettings();
}
export const backupState = { file: '', err: '' };
async function maybeRemind() {
  const last = await getMeta('lastFile'), first = await getMeta('firstRun') || (await setMeta('firstRun', Date.now()), Date.now());
  const since = Date.now() - (last || first);
  if (since < FILE_DAYS * DAY || localStorage.getItem('ib.bkNag') === today()) return;
  localStorage.setItem('ib.bkNag', today());
  const days = Math.round(since / DAY);
  if (await ask(`It's been ${last ? days + ' days since your last backup file' : 'a while and there is no backup file yet'}. Your notes are kept on this device (and in your account if you sync), but a file you keep somewhere else (Drive, email, a computer) is the safest copy. Download one now?`, { ok: 'Download backup' })) await downloadNow();
}

// ---- Settings
async function renderSettings() {
  const box = $('#bkBox'); if (!box) return;
  const snaps = await listSnaps(), dir = await getMeta('dir'), last = await getMeta('lastFile');
  const fmt = t => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const kb = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  let fileLine;
  if (canFolder()) {
    fileLine = dir
      ? `Backup files go to the folder <b>${esc(dir.name)}</b> every day (newest ${KEEP_FILES} kept).${backupState.file === 'permission' ? ' <b>The browser needs your OK again:</b> <button id="bkGrant" class="add">Allow</button>' : ''} <button id="bkForget" class="add">Stop</button>`
      : `Also save a backup file to a folder every day (e.g. a OneDrive or Google Drive folder, so it's off this device): <button id="bkPick" class="add">Choose folder…</button>`;
  } else fileLine = `This browser can't write files on its own, so you'll be reminded to download a backup file every ${FILE_DAYS} days.`;
  box.innerHTML = `<p class="fine">A copy of your notes is saved on this device every day you use Scribble. ${fileLine}${last ? ` Last backup file: ${fmt(last)}.` : ''}${backupState.err ? ` <b>Backup problem:</b> ${esc(backupState.err)}` : ''}</p>
    ${snaps.length ? `<details><summary>Restore from a daily copy (${snaps.length})</summary><div class="bklist">${snaps.map(s => `<div class="bkrow"><span>${s.note ? esc(s.note) + ' · ' : ''}${fmt(s.at)} <i class="fine">${s.n} items, ${kb(s.size)}</i></span>
      <button class="add" data-r="${esc(s.id)}">Restore</button><button class="add" data-d="${esc(s.id)}" title="Download as a backup file">⤓ Download</button></div>`).join('')}</div></details>` : ''}`;
  box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => restoreSnap(b.dataset.r).then(renderSettings));
  box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => downloadSnap(b.dataset.d));
  const pick = $('#bkPick'); if (pick) pick.onclick = () => pickFolder().then(() => toast('Backup file saved')).catch(e => e.name !== 'AbortError' && ask('Couldn\'t use that folder: ' + e.message, { alert: true })).finally(renderSettings);
  const grant = $('#bkGrant'); if (grant) grant.onclick = async () => { backupState.file = await writeFile(true).catch(e => 'error: ' + e.message); renderSettings(); };
  const fg = $('#bkForget'); if (fg) fg.onclick = async () => { if (await ask('Stop saving backup files to that folder? Files already there stay.', { ok: 'Stop' })) { await forgetFolder(); renderSettings(); } };
}

if ($('#bkBox')) {
  setTimeout(daily, 15000);                          // after start-up settles
  setInterval(daily, 60 * 60 * 1000);                // and hourly while open (a new day starts a new copy)
  new MutationObserver(() => { if (!$('#menu').hidden) renderSettings(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
}
