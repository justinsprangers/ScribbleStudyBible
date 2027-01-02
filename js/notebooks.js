// Notebooks: a translation plus its own ink, text boxes and sticky notes (e.g. "KJV · 2027 read-through").
// The first notebook ("main", BSB) keeps the original keys ("JHN.3"); others use "<id>/JHN.3".
// Start a new read-through any time: it gets a fresh notebook and the old one is kept.
// The list lives in IndexedDB "_notebooks", so backups include it. Bookmarks and ribbons are shared.
import { $, st, esc, on, emit, show, toast, ask } from './core.js';
import { getMeta, putMeta, allRecords, deleteKeys } from './store.js';
import { translations, shownTranslations, trById, addApiTranslation, removeApiTranslation, LIVE_SRC } from './translations.js';
import { OFFLINE, wantsOffline } from './offline.js';
import { saveAll, reload } from './viewer.js';
import { toTrash } from './trash.js';
import { badges } from './othermath.js';

export let notebooks = [{ id: 'main', name: 'My notes', tr: 'bsb' }];
export const nbById = id => notebooks.find(n => n.id === id);
const label = n => `${trById(n.tr).name} · ${n.name}`;
export const nbLabel = label;

// Notebooks shown together (ib.others, this device only): a set that includes the one you were in when you ticked the
// first, so switching between them keeps showing the rest. others.js draws them.
const shownIds = () => { try { return (JSON.parse(localStorage.getItem('ib.others')) || []).filter(nbById); } catch (e) { return []; } };
export const shownNbs = () => { const ids = shownIds(); return st.readOnly ? [] : notebooks.filter(n => n.id !== st.nb && ids.includes(n.id)); };
export function toggleShown(id, on) {
  const s = new Set(shownIds());
  if (on) { s.add(id); s.add(st.nb); } else s.delete(id);
  if (![...s].some(x => x !== st.nb)) s.clear();
  if (s.size) localStorage.setItem('ib.others', JSON.stringify([...s])); else localStorage.removeItem('ib.others');
  emit('others');
}
export const nbMark = id => badges(notebooks.map(n => ({ id: n.id, tr: trById(n.tr).name, name: n.name })))[id];

function applyCurrent() {
  setReadUI(false);
  const n = nbById(st.nb) || notebooks[0];
  st.nb = n.id; st.nbTr = n.tr; st.nbLabel = label(n);
  localStorage.setItem('ib.nb', n.id);
  $('#nbBtn').innerHTML = `${esc(trById(n.tr).name)} <span class="caret">▾</span>`;
  $('#nbBtn').title = `Notebook: ${label(n)}. Tap to switch translation or start a new read-through.`;
}
export async function loadNotebooks() {
  const list = await getMeta('_notebooks');
  if (Array.isArray(list) && list.length) notebooks = list;
  applyCurrent();
}
const saveList = () => putMeta('_notebooks', notebooks);

// "Just read": show a translation's text with no notebook. Nothing is loaded or saved and the writing
// tools are hidden; the bar offers to make a notebook or go back. Not remembered across restarts.
let lastNb = 'main';
function setReadUI(on) {
  if (on && !st.readOnly) st.readMargin = false;   // each read-through starts with the margin hidden
  st.readOnly = on;
  document.body.classList.toggle('readonly', on);
  $('#readBar').hidden = !on;
}
function enterRead(tr) {
  if (!st.readOnly) lastNb = st.nb;
  const t = trById(tr);
  st.nb = '__read'; st.nbTr = tr; st.nbLabel = `${t.name} · just reading`;
  setReadUI(true);
  $('#nbBtn').innerHTML = `${esc(t.name)} <span class="caret">▾</span>`;
  $('#nbBtn').title = `Just reading the ${t.full} (no notebook, notes off). Tap to switch.`;
}
export async function justRead(tr) {
  await saveAll();
  enterRead(tr);
  emit('notebook');
  await reload();
}
// Tabs: make a tab's notebook (or "just read" translation) current. The caller loads the pages.
// last = the notebook that tab's "Back to my notes" returns to.
export const readReturn = () => lastNb;
export function useNotebook(id, tr, last) {
  if (id === st.nb && (id !== '__read' || tr === st.nbTr)) { if (st.readOnly && last) lastNb = last; return; }
  if (id === '__read') { enterRead(tr); if (last) lastNb = last; } else { st.nb = id; applyCurrent(); }
  emit('notebook');
}
$('#readBack').onclick = () => switchTo(nbById(lastNb) ? lastNb : 'main');
$('#readMake').onclick = () => create(st.nbTr);

export async function switchTo(id) {
  if (id === st.nb) return;
  await saveAll();
  const prev = nbById(st.nb); if (prev) prev.used = Date.now();
  st.nb = id; applyCurrent();
  const n = nbById(id); if (n) { n.used = Date.now(); saveList(); }
  emit('notebook');
  await reload();
}

// ---- the picker: translation chips (ones you have notebooks in, the rest under "More"), then only the
// picked translation's notebooks. Rename / new read-through / delete sit in each notebook's ⋯ menu.
let pickTr = null, menuFor = null;
$('#nbBtn').onclick = () => { pickTr = st.nbTr; menuFor = null; render(); show('nbSheet'); };
const LIVE = LIVE_SRC;
function ago(t) {
  if (!t) return '';
  const d = Math.floor((Date.now() - t) / 864e5);
  return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
function render() {
  const all = translations(), seen = shownTranslations(), count = id => notebooks.filter(n => n.tr === id).length;
  const used = all.filter(t => count(t.id) || t.id === pickTr), rest = seen.filter(t => !used.includes(t));
  const t = trById(pickTr), mine = notebooks.map((n, i) => [n, i]).filter(([n]) => n.tr === pickTr);
  const rows = mine.map(([n, i]) => `<div class="nbrow${n.id === st.nb ? ' on' : ''}">
      <button class="nbgo" data-i="${i}"><span class="nbname">${esc(n.name)}</span>
        <span class="fine">${n.id === st.nb ? 'Open now' : n.used ? 'Last used ' + ago(n.used) : ''}</span></button>
      <button class="nbmore" data-menu="${i}" title="Rename, new read-through, delete" aria-label="More for ${esc(n.name)}">⋯</button></div>
    ${menuFor === i ? `<div class="nbmenu">
      <button data-ren="${i}">✎ Rename</button>
      <button data-fresh="${i}" title="Start a new notebook in this translation; this one is kept">＋ New read-through</button>
      ${n.id === 'main' ? '' : `<button data-del="${i}" class="danger">🗑 Delete</button>`}</div>` : ''}`).join('');
  $('#nbBody').innerHTML = `<div class="trchips">${used.map(x => `<button data-tr="${x.id}" class="${x.id === pickTr ? 'on' : ''}" title="${esc(x.full)}">${esc(x.name)}${count(x.id) ? `<span class="n">${count(x.id)}</span>` : ''}</button>`).join('')}
      ${rest.length ? `<select id="trMore" aria-label="More translations"><option value="">More</option>${rest.map(x => `<option value="${x.id}" title="${esc(x.full)}">${esc(x.name)}</option>`).join('')}</select>` : ''}</div>
    ${rows || `<p class="fine">No ${esc(t.name)} notebooks yet.</p>`}
    <div class="nbacts"><button class="add" id="nbNew">+ New ${esc(t.name)} notebook</button>
      <button class="add" id="nbRead" title="Read the ${esc(t.full)} without making a notebook; writing is off">${st.readOnly && st.nbTr === pickTr ? 'Just reading this now' : `Just read ${esc(t.name)}`}</button></div>
    ${st.readOnly || notebooks.length < 2 ? '' : `<div class="othpick"><b>Show with ${esc(label(nbById(st.nb) || notebooks[0]))}</b>
      <p class="fine">See other notebooks' marks on the page, view only: highlights are dimmer and margin notes sit beside the page.</p>
      ${notebooks.filter(n => n.id !== st.nb).map(n => { const m = nbMark(n.id); return `<label class="chk"><input type="checkbox" data-oth="${esc(n.id)}"${shownNbs().includes(n) ? ' checked' : ''}><span class="obadge nbc${m.c}">${esc(m.l)}</span><span>${esc(label(n))}</span></label>`; }).join('')}</div>`}
    ${!LIVE.includes(t.src) ? '' : t.ownKey && !localStorage.getItem('ib.key') ? `<p class="fine">The ${esc(t.name)} needs a free API.Bible key of your own that includes it (Settings ⚙ → Bibles &amp; keys).</p>` : OFFLINE[t.id] ? `<p class="fine">${wantsOffline(t.id) ? `The ${esc(t.name)} is set to work offline on this device (Settings ⚙ → Bibles &amp; keys).` : `The ${esc(t.name)} needs internet, unless you download it in Settings ⚙ → Bibles &amp; keys.`}</p>` : `<p class="fine">The ${esc(t.name)} needs internet; its text is never saved, only your notes.</p>`}
    <p class="fine">Each notebook has its own ink, text boxes and sticky notes. Bookmarks, ribbons and history are shared, and My Stuff searches all notebooks.</p>
    <details class="nbapi"><summary class="fine">Other translations from API.Bible (needs your own key)</summary>
      <button class="add" id="addApiTr">+ Add a translation from API.Bible</button>
      ${all.filter(x => x.src === 'apibible' && !['niv', 'nasb', 'csb', 'nlt', 'nkjv'].includes(x.id)).map(x => `<div class="srow"><span class="fine">${esc(x.name)} (Bible ID ${esc(x.bibleId())})</span><button class="mini" data-rmtr="${x.id}">Remove</button></div>`).join('')}
    </details>`;
  const B = $('#nbBody');
  B.querySelectorAll('[data-tr]').forEach(el => el.onclick = () => { pickTr = el.dataset.tr; menuFor = null; render(); });
  if ($('#trMore')) $('#trMore').onchange = e => { if (e.target.value) { pickTr = e.target.value; menuFor = null; render(); } };
  B.querySelectorAll('[data-i]').forEach(el => el.onclick = () => { show('nbSheet', false); switchTo(notebooks[+el.dataset.i].id); });
  B.querySelectorAll('[data-menu]').forEach(el => el.onclick = () => { menuFor = menuFor === +el.dataset.menu ? null : +el.dataset.menu; render(); });
  B.querySelectorAll('[data-oth]').forEach(el => el.onchange = () => toggleShown(el.dataset.oth, el.checked));
  $('#nbNew').onclick = () => create(pickTr);
  $('#nbRead').onclick = () => { show('nbSheet', false); justRead(pickTr); };
  B.querySelectorAll('[data-fresh]').forEach(el => el.onclick = () => { const n = notebooks[+el.dataset.fresh]; create(n.tr, `${new Date().getFullYear()} read-through`); });
  B.querySelectorAll('[data-ren]').forEach(el => el.onclick = async () => {
    const n = notebooks[+el.dataset.ren], name = await ask('Notebook name:', { input: n.name });
    if (name && name.trim()) { n.name = name.trim(); menuFor = null; await saveList(); applyCurrent(); render(); emit('notebook-renamed'); }
  });
  B.querySelectorAll('[data-del]').forEach(el => el.onclick = async () => {
    const n = notebooks[+el.dataset.del];
    const all = await allRecords(), keys = Object.keys(all).filter(k => k.startsWith(n.id + '/'));
    if (!(await ask(`Delete the notebook "${label(n)}" and its notes in ${keys.length} chapter${keys.length === 1 ? '' : 's'}? You can restore it from My Stuff → Trash for 30 days.`, { ok: 'Delete' }))) return;
    if (n.id === st.nb) await switchTo('main');
    const fresh = await allRecords();                 // after switching away, so the last edits are included
    await toTrash('notebook', `Notebook: ${label(n)}`, Object.fromEntries(keys.map(k => [k, fresh[k] ?? all[k]])), { nb: { ...n } });
    await deleteKeys(keys);
    notebooks = notebooks.filter(x => x !== n); menuFor = null; await saveList(); render();
    toast(`Deleted "${n.name}" (it's in My Stuff → Trash for 30 days)`);
  });
  $('#addApiTr').onclick = async () => {
    const name = await ask('Translation name (e.g. NASB):', { input: '' }); if (!name || !name.trim()) return;
    const id = await ask(`API.Bible Bible ID for the ${name.trim().toUpperCase()} (find it in your API.Bible dashboard under Bibles):`, { input: '' });
    if (!id || !id.trim()) return;
    if (!addApiTranslation(name.trim(), id.trim())) return toast('That translation is already in the list');
    render();
  };
  B.querySelectorAll('[data-rmtr]').forEach(el => el.onclick = async () => {
    const id = el.dataset.rmtr;
    if (notebooks.some(n => n.tr === id)) return ask('A notebook uses this translation. Delete that notebook first.', { alert: true });
    removeApiTranslation(id); render();
  });
}
// Trash → Restore puts the notebook back in the list (its pages are restored by trash.js).
export async function restoreNotebook(nb) {
  if (!nbById(nb.id)) { notebooks.push(nb); await saveList(); }
  emit('notebook-renamed');
  if (!$('#nbSheet').hidden) render();
}
// Add a notebook without opening it (the lasso's "To notebook…" uses it too). Returns it, or nothing if cancelled.
export async function newNotebook(tr, name) {
  const t = trById(tr);
  name = await ask(`Name for the new ${t.name} notebook:`, { input: name || (notebooks.some(n => n.tr === tr) ? `${new Date().getFullYear()} read-through` : 'My notes') });
  if (!name || !name.trim()) return;
  const n = { id: tr + '-' + Date.now().toString(36), name: name.trim(), tr };
  notebooks.push(n);
  await saveList();
  return n;
}
async function create(tr, name) {
  const n = await newNotebook(tr, name); if (!n) return;
  show('nbSheet', false);
  await switchTo(n.id);
  toast(`Now in ${label(n)}`);
}
on('translations', () => { if (!$('#nbSheet').hidden) render(); });
