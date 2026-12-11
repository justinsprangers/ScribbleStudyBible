// Notebooks: a translation plus its own ink, text boxes and sticky notes (e.g. "KJV · 2027 read-through").
// The first notebook ("main", BSB) keeps the original keys ("JHN.3"); others use "<id>/JHN.3".
// Start a new read-through any time: it gets a fresh notebook and the old one is kept.
// The list lives in IndexedDB "_notebooks", so backups include it. Bookmarks and ribbons are shared.
import { $, st, esc, on, emit, show, toast, ask } from './core.js';
import { getMeta, putMeta, allRecords, deleteKeys } from './store.js';
import { translations, trById, addApiTranslation, removeApiTranslation } from './translations.js';
import { saveAll, reload } from './viewer.js';

export let notebooks = [{ id: 'main', name: 'My notes', tr: 'bsb' }];
export const nbById = id => notebooks.find(n => n.id === id);
const label = n => `${trById(n.tr).name} · ${n.name}`;

function applyCurrent() {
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

export async function switchTo(id) {
  if (id === st.nb) return;
  await saveAll();
  st.nb = id; applyCurrent();
  emit('notebook');
  await reload();
}

// ---- the picker
$('#nbBtn').onclick = () => { render(); show('nbSheet'); };
function render() {
  const byTr = translations();
  const rows = notebooks.map((n, i) => `<div class="nbrow${n.id === st.nb ? ' on' : ''}">
      <button class="nbgo" data-i="${i}"><span class="trbadge">${esc(trById(n.tr).name)}</span>${esc(n.name)}</button>
      <button class="mini" data-fresh="${i}" title="Start a new read-through in this translation (this notebook is kept)">New read-through</button>
      <button class="mini" data-ren="${i}" title="Rename">✎</button>
      ${n.id === 'main' ? '' : `<button class="mini" data-del="${i}" title="Delete this notebook and its notes">🗑</button>`}</div>`).join('');
  $('#nbBody').innerHTML = `<p class="fine">Each notebook is a translation with its own ink, text boxes and sticky notes. Bookmarks, ribbons and history are shared. My Stuff searches all notebooks.</p>
    ${rows}
    <h4>New notebook</h4>
    <div class="trpick">${byTr.map(t => `<button data-new="${t.id}" title="${esc(t.full)}">${esc(t.name)}</button>`).join('')}</div>
    <p class="fine">NIV, ESV, NASB and CSB need internet; their text is never saved, only your notes. Other API.Bible translations need your own key (Settings ⚙).</p>
    <button class="add" id="addApiTr">+ Add a translation from API.Bible (your own key)</button>
    ${byTr.filter(t => t.src === 'apibible' && !['niv', 'nasb', 'csb'].includes(t.id)).map(t => `<div class="srow"><span class="fine">${esc(t.name)} (Bible ID ${esc(t.bibleId())})</span><button class="mini" data-rmtr="${t.id}">Remove</button></div>`).join('')}`;
  const B = $('#nbBody');
  B.querySelectorAll('[data-i]').forEach(el => el.onclick = () => { show('nbSheet', false); switchTo(notebooks[+el.dataset.i].id); });
  B.querySelectorAll('[data-new]').forEach(el => el.onclick = () => create(el.dataset.new));
  B.querySelectorAll('[data-fresh]').forEach(el => el.onclick = () => { const n = notebooks[+el.dataset.fresh]; create(n.tr, `${new Date().getFullYear()} read-through`); });
  B.querySelectorAll('[data-ren]').forEach(el => el.onclick = async () => {
    const n = notebooks[+el.dataset.ren], name = await ask('Notebook name:', { input: n.name });
    if (name && name.trim()) { n.name = name.trim(); await saveList(); applyCurrent(); render(); emit('notebook-renamed'); }
  });
  B.querySelectorAll('[data-del]').forEach(el => el.onclick = async () => {
    const n = notebooks[+el.dataset.del];
    const keys = Object.keys(await allRecords()).filter(k => k.startsWith(n.id + '/'));
    if (!(await ask(`Delete the notebook "${label(n)}" and its notes in ${keys.length} chapter${keys.length === 1 ? '' : 's'}? This can't be undone (export a backup first if you might want them).`, { ok: 'Delete' }))) return;
    if (n.id === st.nb) await switchTo('main');
    await deleteKeys(keys);
    notebooks = notebooks.filter(x => x !== n); await saveList(); render();
    toast(`Deleted "${n.name}"`);
  });
  const add = $('#addApiTr');
  add.onclick = async () => {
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
async function create(tr, name) {
  const t = trById(tr);
  name = await ask(`Name for the new ${t.name} notebook:`, { input: name || (notebooks.some(n => n.tr === tr) ? `${new Date().getFullYear()} read-through` : 'My notes') });
  if (!name || !name.trim()) return;
  const id = tr + '-' + Date.now().toString(36);
  notebooks.push({ id, name: name.trim(), tr });
  await saveList();
  show('nbSheet', false);
  await switchTo(id);
  toast(`Now in ${t.name} · ${name.trim()}`);
}
on('translations', () => { if (!$('#nbSheet').hidden) render(); });
