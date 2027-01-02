// Trash: deleted notebooks, sermons, sticky notes and reading plans are kept for 30 days and can be restored
// (My Stuff → Trash). Each item is one IndexedDB record "_trash/<id>" = {id, kind, label, at, recs, extra}:
// recs = the records to put back ({key: value}), extra = what else restoring needs (the notebook entry, the
// note and its chapter key, the plan). kind 'part' = ink, a note etc. you didn't keep when two devices disagreed. The trash stays on this device: sync skips "_trash" keys (deleting
// still syncs; restoring writes the records again, and those sync back to your other devices).
// Restore code loads its modules on demand so this file can be imported anywhere without import cycles.
import { emit } from './core.js';
import { getPrefix, idb, putRecords, loadRecord, saveRecord } from './store.js';

const DAYS = 30, KEY = id => '_trash/' + id;

export async function toTrash(kind, label, recs = {}, extra = {}) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  await idb('readwrite', s => s.put({ id, kind, label, at: Date.now(), recs, extra }, KEY(id)));
  emit('trash');
}

export async function trashList() {
  const all = (await getPrefix('_trash/')) || [], cut = Date.now() - DAYS * 864e5;
  const old = all.filter(t => t.at < cut);
  if (old.length) await idb('readwrite', s => { for (const t of old) s.delete(KEY(t.id)); return null; });
  return all.filter(t => t.at >= cut).sort((a, b) => b.at - a.at);
}

export async function emptyTrash() {
  const all = (await getPrefix('_trash/')) || [];
  await idb('readwrite', s => { for (const t of all) s.delete(KEY(t.id)); return null; });
  emit('trash');
}

export async function restore(id) {
  const t = await idb('readonly', s => s.get(KEY(id)));
  if (!t) return false;
  if (t.kind === 'note') {
    const { key, note } = t.extra, V = await import('./viewer.js'), N = await import('./notes.js');
    const page = V.pages.find(p => p.key === key);
    if (page) { page.notes.push(note); N.addNoteEl(page, note); page.changed(); await page.save(); }
    else {
      const rec = (await loadRecord(key)) || { strokes: [], texts: [], notes: [] };
      await saveRecord(key, rec.strokes || [], rec.texts || [], [...(rec.notes || []), note]);
    }
  } else if (t.kind === 'part') {                                 // a version not kept (review.js): added back beside what's there
    const { key, part } = t.extra, V = await import('./viewer.js'), r = (await V.saveAll(), await loadRecord(key)) || {}, add = (l, n = 0) => {
      const have = new Set((r[l] || []).map(x => x.id));
      return (r[l] || []).concat((part[l] || []).map(x => have.has(x.id) ? { ...x, id: id + n++ } : x));
    };
    await saveRecord(key, (r.strokes || []).concat(part.strokes || []), add('texts'), add('notes'), r.extra || 0, add('imgs'));
    if (V.pages.some(p => p.key === key)) await V.reload();
  } else {
    if (Object.keys(t.recs).length) await putRecords(t.recs);
    if (t.kind === 'notebook') {
      const NB = await import('./notebooks.js');
      await NB.restoreNotebook(t.extra.nb);
    } else if (t.kind === 'sermon') {
      const S = await import('./sermons.js');
      await S.loadSermons();
    } else if (t.kind === 'plan') {
      const R = await import('./reading.js');
      await R.restorePlan(t.extra.plan);
    }
  }
  await idb('readwrite', s => s.delete(KEY(id)));
  emit('trash');
  return true;
}
