// Lasso → "To notebook…": move or copy the selection to the same chapter in another notebook. Items keep their
// verse anchor, so in another translation they still sit beside their verse. Written to the other notebook first
// and only then taken off this page, so a failure can leave a duplicate but never lose anything.
import { $, on, emit, els, esc, show, toast, inkKey, refName, zoneOf } from './core.js';
import { loadRecord, saveRecord, getMeta, putMeta, deleteKeys } from './store.js';
import { notebooks, newNotebook } from './notebooks.js';
import { trById } from './translations.js';
import { addTextEl, plainText } from './textboxes.js';
import { addNoteEl, plainNote, removeNote, closeNote, openNoteId } from './notes.js';
import { addImgEls } from './images.js';

const label = n => `${trById(n.tr).name} · ${n.name}`;
const plural = (n, one, many = one + 's') => n ? `${n} ${n === 1 ? one : many}` : '';
const list = a => a.filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
const others = x => [plural(x.texts.length, 'text box', 'text boxes'), plural(x.notes.length, 'sticky note', 'sticky notes'), plural(x.imgs.length, 'picture')];
const extrasText = x => list(others(x)), allText = x => list([plural(x.strokes.length, 'ink mark'), ...others(x)]);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Plain copies ready to save in another notebook. copy = new ids (a picture's data is stored under its id).
function pack(x, sameTr, copy) {
  const strokes = x.strokes.map(s => { const n = structuredClone(s); if (!sameTr) delete n.q; return n; });   // q = words covered: found again in the other translation
  const texts = x.texts.map(t => structuredClone(plainText(t))), notes = x.notes.map(n => structuredClone(plainNote(n)));
  const pics = [], imgs = x.imgs.map(({ id, x, y, w, h, z, a, ink }) => {
    const n = structuredClone({ id, x, y, w, h, z, a, ...(ink ? { ink } : {}) });
    if (copy) { n.id = newId(); pics.push([id, n.id]); }
    return n;
  });
  if (copy) for (const n of notes) n.id = newId();
  return { strokes, texts, notes, imgs, pics };
}
const same = { strokes: s => [s.t, s.c, s.w, s.p.join()].join('|'), texts: t => [t.x, t.y, t.t].join('|'), notes: n => n.id, imgs: i => i.id };
const KINDS = Object.keys(same);
const save = (key, r) => saveRecord(key, r.strokes, r.texts, r.notes, r.extra || 0, r.imgs);
async function record(key) { const r = await loadRecord(key) || {}; for (const k of KINDS) r[k] ||= []; return r; }

export async function putInto(key, pack) {
  for (const [from, to] of pack.pics) { const d = await getMeta('_img/' + from); if (d) await putMeta('_img/' + to, d); }
  const r = await record(key);
  for (const k of KINDS) r[k] = r[k].concat(structuredClone(pack[k]));
  await save(key, r);
}
export async function takeFrom(key, pack) {
  const r = await record(key);
  for (const k of KINDS) for (const it of pack[k]) { const i = r[k].findIndex(o => same[k](o) === same[k](it)); if (i >= 0) r[k].splice(i, 1); }
  await save(key, r);
  if (pack.pics.length) await deleteKeys(pack.pics.map(([, to]) => '_img/' + to));
}

// This page: take the items off, or (undo) put them back.
function lift(page, x) {
  for (const s of x.strokes) { page.strokes.splice(page.strokes.indexOf(s), 1); els.get(s).remove(); }
  for (const t of x.texts) { page.texts.splice(page.texts.indexOf(t), 1); for (const b of [...page.boxL.children]) if (b._t === t) b.remove(); }
  for (const n of x.notes) { if (openNoteId() === n.id) closeNote(); if (page.notes.includes(n)) removeNote(page, n); }
  if (x.imgs.length) { page.imgs = page.imgs.filter(i => !x.imgs.includes(i)); addImgEls(page); }
  page.changed(); page.fit();
}
function putBack(page, x) {
  for (const s of x.strokes) { page.strokes.push(s); page.addStrokeEl(s); }
  for (const t of x.texts) { page.texts.push(t); addTextEl(page, t); }
  for (const n of x.notes) { page.notes.push(n); addNoteEl(page, n); }
  if (x.imgs.length) { page.imgs.push(...x.imgs); addImgEls(page); }
  page.changed(); page.fit();
}

// From another notebook onto this page (others.js): copies with ids of their own, one undo step.
export async function copyHere(page, x) {
  const p = pack(x, true, true); for (const t of p.texts) t.id = newId();
  const pics = async () => { for (const [from, to] of p.pics) { const d = await getMeta('_img/' + from); if (d) await putMeta('_img/' + to, d); } };
  await pics(); putBack(page, p);
  emit('undoPush', { page, run: {
    undo: () => { lift(page, p); if (p.pics.length) deleteKeys(p.pics.map(([, to]) => '_img/' + to)); },
    redo: async () => { await pics(); putBack(page, p); },
  } });
  toast(`Copied ${allText(p)} here`);
}

let queue = Promise.resolve();                              // undo and redo pressed quickly run one after the other
const later = fn => queue = queue.then(fn).catch(() => toast("Couldn't update the other notebook"));
async function send(page, x, nb, copy) {
  const key = inkKey(nb.id, page.b, page.c), p = pack(x, nb.tr === page.tr, copy);
  const go = async () => { await putInto(key, p); if (!copy) { lift(page, x); await page.save(); } };
  try { await go(); } catch (e) { toast("Couldn't write to that notebook. Nothing was moved."); return; }
  emit('undoPush', { page, run: {
    undo: () => { if (!copy) putBack(page, x); later(async () => { if (!copy) await page.save(); await takeFrom(key, p); }); },
    redo: () => later(go),
  } });
  toast(`${copy ? 'Copied' : 'Moved'} ${allText(x)} to ${label(nb)}`);
}

// ---- the sheet
on('lassoSend', sel => {
  const { page } = sel, body = $('#sendBody'), extras = extrasText(sel);
  let copy = false, withExtras = true;
  const picked = () => withExtras || !sel.strokes.length ? sel : { ...sel, texts: [], notes: [], imgs: [] };
  const books = notebooks.filter(n => n.id !== page.nb).sort((a, b) => (b.used || 0) - (a.used || 0));
  const onText = sel.strokes.some(s => zoneOf(s) === 't');
  const go = nb => { show('sendSheet', false); emit('lassoClear'); return send(page, picked(), nb, copy); };
  const draw = () => {
    body.innerHTML = `<p class="fine">${esc(allText(picked()))} from ${esc(refName(page.b, page.c))}, to the same chapter in the notebook you pick.</p>
      <div class="set-btns" role="group" aria-label="Move or copy"><button data-copy="0" class="${copy ? '' : 'on'}" aria-pressed="${!copy}">Move</button><button data-copy="1" class="${copy ? 'on' : ''}" aria-pressed="${copy}">Copy (keep it here too)</button></div>
      ${sel.strokes.length && extras ? `<label class="sendx"><input type="checkbox" id="sendExtras"${withExtras ? ' checked' : ''}> Include the ${esc(extras)} inside the loop</label>` : ''}
      ${books.map((n, i) => `<div class="nbrow"><button class="nbgo" data-to="${i}"><span class="nbname">${esc(n.name)}</span><span class="fine">${esc(trById(n.tr).name)}</span></button></div>`).join('') || '<p class="fine">You have no other notebooks yet.</p>'}
      <div class="nbacts"><button class="add" id="sendNew">+ New ${esc(trById(page.tr).name)} notebook</button></div>
      ${onText && books.some(n => n.tr !== page.tr) ? '<p class="fine">Marks on the Bible text may not line up in another translation, because its words sit in different places. Margin notes stay beside their verse.</p>' : ''}`;
    body.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { copy = b.dataset.copy === '1'; draw(); });
    if ($('#sendExtras')) $('#sendExtras').onchange = e => { withExtras = e.target.checked; draw(); };
    body.querySelectorAll('[data-to]').forEach(b => b.onclick = () => go(books[+b.dataset.to]));
    $('#sendNew').onclick = async () => { const nb = await newNotebook(page.tr); if (nb) go(nb); };
  };
  draw(); show('sendSheet');
});
