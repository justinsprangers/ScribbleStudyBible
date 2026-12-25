// My Stuff → Tags: groups that open to their subgroups (the tags), a page for a whole group or one tag, and
// editing: groups, names, merging, deleting, and loading a sorting file (tags.js applySort).
import { $, B, st, esc, refName, toast, ask } from './core.js';
import { collect, tagName, tagGroups, groupOf, addGroup, renameGroup, shiftGroup, removeGroup, setGroup, addSub, renameTag, mergeTag, deleteTag, applySort } from './tags.js';
import { verseText } from './search.js';
import { pageFor } from './viewer.js';
import { openNote } from './notes.js';
import { nbById, switchTo } from './notebooks.js';
import { sermons, openSermon } from './sermons.js';
import { beforeImport, addNotes } from './olivetree.js';

let at = null, editing = false, list, go, run = 0;      // at: null (all groups) | {g: group index} | {t: tag}
const openG = new Set(JSON.parse(localStorage.getItem('ib.tagOpen') || '[]'));   // groups left open, by name
const KIND = { verse: 'verse', note: 'sticky note', text: 'text box', sermon: 'sermon' };
const idOf = it => [it.kind, it.b, it.c, it.v, it.nb, it.id, it.kind === 'text' ? it.snippet : ''].join('|');
const order = (a, b) => (a.kind === 'sermon') - (b.kind === 'sermon') || a.b - b.b || a.c - b.c || (a.v || 0) - (b.v || 0);

export async function renderTags(el, goTo) {
  list = el; go = goTo;
  const mine = ++run, all = await collect();
  if (mine !== run) return;                              // a newer draw started meanwhile
  if (at && at.g != null && !tagGroups()[at.g]) at = null;
  if (at && at.t && !all.has(at.t) && groupOf(at.t) < 0) at = null;
  if (!at) return home(all);
  if (at.t) return page(all, tagName(at.t), [[null, all.get(at.t) || []]], at.t);
  const g = tagGroups()[at.g];
  page(all, g.n, g.t.map(t => [t, all.get(t) || []]).filter(x => x[1].length));
}
const redraw = () => renderTags(list, go);
const to = x => { at = x; list.scrollTop = 0; redraw(); };

function home(all) {
  const groups = tagGroups(), grouped = new Set(groups.flatMap(g => g.t));
  const loose = [...all.keys()].filter(t => !grouped.has(t)).sort((a, b) => tagName(a).localeCompare(tagName(b)));
  const n = t => (all.get(t) || []).length;
  const chip = t => `<button class="tagchip big" data-t="${esc(t)}">${esc(tagName(t))} <i>${n(t)}</i></button>`;
  const total = g => new Set(g.t.flatMap(t => (all.get(t) || []).map(idOf))).size;
  list.innerHTML = `<div class="srowbtns"><button class="add" id="tgEdit">${editing ? 'Done' : 'Edit groups'}</button>` +
    (editing ? `<button class="add" id="tgAdd">+ Group</button><button class="add" id="tgLoad" title="File many verses into groups at once, from a .json file">Load a sorting file…</button><input type="file" id="tgFile" accept=".json,application/json" hidden>` : '') + '</div>' +
    groups.map((g, i) => `<details class="tgroup" data-g="${i}"${openG.has(g.n) || editing ? ' open' : ''}><summary><b>${esc(g.n)}</b> <span class="fine">${total(g)}</span></summary>` +
      (editing ? `<div class="tgedit"><button class="mini" data-ren="${i}">Rename</button><button class="mini" data-up="${i}"${i ? '' : ' disabled'}>↑ Up</button><button class="mini" data-dn="${i}"${i < groups.length - 1 ? '' : ' disabled'}>↓ Down</button><button class="mini" data-sub="${i}">+ Subgroup</button><button class="mini" data-rm="${i}">Remove</button></div>` : '') +
      `<div class="tagcloud">${total(g) ? `<button class="tagchip big all" data-all="${i}">All <i>${total(g)}</i></button>` : ''}${g.t.map(chip).join('')}</div></details>`).join('') +
    (loose.length ? `${groups.length ? '<h4>Not in a group</h4>' : ''}<div class="tagcloud">${loose.map(chip).join('')}</div>` : '') +
    (groups.length || loose.length ? '' : '<p class="fine">No tags yet.</p>') +
    '<p class="fine">Tag verses from the Study panel (the <i>#</i> button in its header), or type #words in sticky notes, text boxes and sermon pages.</p>';
  const each = (sel, fn) => list.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
  each('[data-t]', b => to({ t: b.dataset.t }));
  each('[data-all]', b => to({ g: +b.dataset.all }));
  list.querySelectorAll('.tgroup').forEach(d => d.ontoggle = () => {
    if (editing) return;
    const name = groups[+d.dataset.g] && groups[+d.dataset.g].n; if (!name) return;
    if (d.open) openG.add(name); else openG.delete(name);
    localStorage.setItem('ib.tagOpen', JSON.stringify([...openG]));
  });
  $('#tgEdit').onclick = () => { editing = !editing; redraw(); };
  if (!editing) return;
  const name = async (msg, input, ok) => ((await ask(msg, { input, ok })) || '').trim();
  $('#tgAdd').onclick = async () => { const n = await name('Name of the new group:', '', 'Add'); if (n) await addGroup(n); };
  each('[data-ren]', async b => { const n = await name('Group name:', groups[+b.dataset.ren].n, 'Rename'); if (n) await renameGroup(+b.dataset.ren, n); });
  each('[data-up]', b => shiftGroup(+b.dataset.up, -1));
  each('[data-dn]', b => shiftGroup(+b.dataset.dn, 1));
  each('[data-sub]', async b => { const n = await name(`New subgroup in ${groups[+b.dataset.sub].n}:`, '', 'Add'); if (n) await addSub(+b.dataset.sub, n); });
  each('[data-rm]', async b => { if (await ask(`Remove the group "${groups[+b.dataset.rm].n}"? Its tags and verses stay, under "Not in a group".`, { ok: 'Remove' })) await removeGroup(+b.dataset.rm); });
  $('#tgLoad').onclick = () => $('#tgFile').click();
  $('#tgFile').onchange = e => e.target.files[0] && load(e.target.files[0]);
}

// One tag, or a whole group with a heading per subgroup.
function page(all, title, sections, tag) {
  const items = [], count = new Set(sections.flatMap(s => s[1].map(idOf))).size, gi = tag ? groupOf(tag) : -1;
  const hit = it => {
    const nb = it.nb && it.nb !== 'main' ? nbById(it.nb) : null;
    const head = it.kind === 'sermon' ? esc(it.label) : `${refName(it.b, it.c)}${it.v ? ':' + it.v : ''}${nb ? ` <i class="fine">(${esc(nb.name)})</i>` : ''}`;
    const body = it.kind === 'verse' ? esc(verseText(it.b, it.c + 1, it.v) || '') : esc(it.snippet || '');
    return `<button class="hit" data-i="${items.push(it) - 1}"><b>${head}</b> <span class="fine">${KIND[it.kind]}</span><br>${body}</button>`;
  };
  const others = [...new Set([...tagGroups().flatMap(g => g.t), ...all.keys()])].filter(t => t !== tag).sort((a, b) => tagName(a).localeCompare(tagName(b)));
  list.innerHTML = `<div class="thead"><button class="back">‹ All tags</button><b>${esc(title)}</b> <span class="fine">${count}${gi >= 0 ? ` · in ${esc(tagGroups()[gi].n)}` : ''}</span></div>` +
    (tag ? `<details class="tgtag"><summary class="fine">Edit this tag</summary><div class="tgedit"><button class="mini" id="tgRen">Rename</button>
      <label class="fine">Group <select id="tgGrp"><option value="-1">None</option>${tagGroups().map((g, i) => `<option value="${i}"${i === gi ? ' selected' : ''}>${esc(g.n)}</option>`).join('')}</select></label>
      <label class="fine">Merge into <select id="tgMrg"><option value="">Choose…</option>${others.map(t => `<option value="${esc(t)}">${esc(tagName(t))}</option>`).join('')}</select></label>
      <button class="mini" id="tgDel">Delete</button></div></details>` : '') +
    sections.map(([t, its]) => (t ? `<h4>${esc(tagName(t))} <span class="fine">${its.length}</span></h4>` : '') + its.slice().sort(order).map(hit).join('')).join('') +
    (count ? '' : '<p class="fine">Nothing here yet.</p>');
  list.querySelector('.back').onclick = () => to(null);
  list.querySelectorAll('.hit').forEach(el => el.onclick = async () => {
    const it = items[+el.dataset.i];
    if (it.kind === 'sermon') { const s = sermons.find(x => x.id === it.id); if (s) openSermon(s); return; }
    if (it.nb && it.nb !== st.nb && nbById(it.nb)) await switchTo(it.nb);
    await go(it.b, it.c, it.v || null);
    if (it.kind === 'note') { const p = pageFor(it.b, it.c), n = p && p.notes.find(x => x.id === it.id); if (n) openNote(p, n); }
  });
  if (!tag) return;
  $('#tgRen').onclick = async () => { const n = ((await ask('Name of this tag:', { input: tagName(tag).replace(/^#/, ''), ok: 'Rename' })) || '').trim(); if (n) await renameTag(tag, n); };
  $('#tgGrp').onchange = e => setGroup(tag, +e.target.value);
  $('#tgMrg').onchange = async e => {
    const into = e.target.value; if (!into) return;
    if (!(await ask(`Merge "${tagName(tag)}" into "${tagName(into)}"? Everything under it moves there. A restore point is saved first.`, { ok: 'Merge' }))) { e.target.value = ''; return; }
    await beforeImport('merging tags'); at = { t: into }; await mergeTag(tag, into);
  };
  $('#tgDel').onclick = async () => {
    if (!(await ask(`Delete the tag "${tagName(tag)}" from every verse? The verses, notes and highlights stay. A restore point is saved first.`, { ok: 'Delete' }))) return;
    await beforeImport('deleting a tag'); at = null; await deleteTag(tag);
  };
}

async function load(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'Scribble tags' || !Array.isArray(d.groups)) throw new Error("this isn't a Scribble tag sorting file");
    const nv = Object.keys(d.verses || {}).length, notes = (d.notes || []).map(n => { const [code, c, v] = n.ref.split('.'); return { b: B.findIndex(b => b.code === code), c: c - 1, v: +v, id: String(n.id), t: String(n.t) }; }).filter(n => n.b >= 0);
    if (!(await ask(`Sort ${nv} verses into ${d.groups.length} groups and ${d.groups.reduce((a, g) => a + g.t.length, 0)} subgroups?${notes.length ? ` ${notes.length} sticky note${notes.length > 1 ? 's are' : ' is'} added too.` : ''} On those verses the old tags are replaced; verses you changed since are left alone. A restore point is saved first.`, { ok: 'Sort them' }))) return;
    await beforeImport('sorting tags');
    editing = false; at = null;
    const r = await applySort(d), added = notes.length ? await addNotes(notes) : 0;
    toast(`${r.changed} verses sorted${r.left ? `, ${r.left} left alone` : ''}${added ? `, ${added} note added` : ''}`);
  } catch (e) { toast(`Couldn't load that: ${e.message}`); }
}
