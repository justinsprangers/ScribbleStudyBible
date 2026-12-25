// Import an Olive Tree notes export (the CSV from Olive Tree's "Export notes") into the main notebook (BSB).
//   Highlights -> real highlighter strokes over the verses' lines, in the nearest Scribble color. They behave
//     like hand-drawn ones (erase, lasso, sync). A highlight you gave your own title also gets a sticky note.
//   Notes, devotionals, questions, conversations -> sticky notes in the margin beside their first verse.
//   Tags -> verse tags (_tags). Book ribbons -> ribbons (_marks).
//   Skipped: reading logs (BibleTracker's job), church services (sermons come in through My Stuff → Sermons → Import…),
//     notes with no Bible reference.
// Parsing lives in otparse.js. Every item gets an id from its contents ("ot…", on strokes as s.ot and as the note id), so importing the
// same file again only adds what's new. A restore point is saved first (Settings → Restore).
// Chapters are built off screen (like print.js) at scale 1 so the strokes land on the text's real lines.
import { B, st, r1, offX, ZONE, HL_WIDTHS, refName, toast, ask, emit } from './core.js';
import { bbox } from './geometry.js';
import { ChapterPage } from './page.js';
import { ICON } from './notes.js';
import { getMeta, putMeta } from './store.js';
import { marks, saveMarks, RIBBON_COLORS } from './marks.js';
import { loadTags } from './tags.js';
import { parseCsv, plan, chapIdx } from './otparse.js';

// Lines of BSB text from verse v0 through v1 on a rendered page, as [{y, x0, x1, bot}] in page units (bot = the
// lowest glyph bottom on the line). With words = [w0, w1] (v0 === v1), only those words of the verse, counted
// like the PDF marks tool (data/pdf-marks/) does: runs of letters/digits (with ' or ’ inside), verse numbers and headings left out.
const WORD = /[\p{L}\p{N}]+(?:['\u2019][\p{L}\p{N}]+)*/gu;
export function lineRuns(page, v0, v1, words) {
  const top = page.el.getBoundingClientRect().top, left = page.el.getBoundingClientRect().left, k = st.k;
  const rects = [], rg = document.createRange(), nodes = [];
  const walker = document.createTreeWalker(page.text, NodeFilter.SHOW_TEXT);
  let cur = 0;                                         // the verse the walker is in
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const sup = n.parentElement.closest('sup[data-v]');
    if (sup) { cur = +sup.dataset.v; continue; }       // verse numbers aren't highlighted
    if (cur < v0 || cur > v1 || n.parentElement.closest('h2, .tcopy') || !n.textContent.trim()) continue;
    nodes.push(n);
  }
  if (!words) for (const n of nodes) { rg.selectNodeContents(n); for (const r of rg.getClientRects()) if (r.width > 1) rects.push(r); }
  else {
    // The verse's text as one string (nodes in one block joined directly, blocks apart), mapped back to nodes.
    let text = '', map = [], prevBlk = null;
    for (const n of nodes) {
      const blk = n.parentElement.closest('p');
      if (prevBlk && blk !== prevBlk) { text += ' '; map.push(null); }
      prevBlk = blk;
      for (let i = 0; i < n.textContent.length; i++) { text += n.textContent[i]; map.push([n, i]); }
    }
    let wi = 0;
    for (const m of text.matchAll(WORD)) {
      if (wi >= words[0] && wi <= words[1]) {
        for (let i = m.index; i < m.index + m[0].length; i++) {
          const at = map[i]; if (!at) continue;
          rg.setStart(at[0], at[1]); rg.setEnd(at[0], at[1] + 1);
          for (const r of rg.getClientRects()) if (r.width > 0) rects.push(r);
        }
      }
      if (++wi > words[1]) break;
    }
  }
  const lh = page.lineH || 30, lines = [];
  for (const r of rects) {
    const mid = ((r.top + r.bottom) / 2 - top) / k, x0 = (r.left - left) / k, x1 = (r.right - left) / k, bot = (r.bottom - top) / k;
    const ln = lines.find(l => Math.abs(l.y - mid) < lh * 0.4);
    if (ln) { ln.x0 = Math.min(ln.x0, x0); ln.x1 = Math.max(ln.x1, x1); ln.bot = Math.max(ln.bot, bot); }
    else lines.push({ y: mid, x0, x1, bot });
  }
  return lines.filter(l => l.x1 - l.x0 > 2).sort((a, b) => a.y - b.y);
}

// Run fn(page) on each chapter [{b, c}], built off screen at scale 1 in the main notebook (BSB), then saved.
export async function eachChapterOffscreen(jobs, fn) {
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:-30000px;top:0;width:1080px';
  document.body.append(box);
  const keep = { k: st.k, nb: st.nb, nbTr: st.nbTr, ro: st.readOnly, nbLabel: st.nbLabel };
  Object.assign(st, { k: 1, nb: 'main', nbTr: 'bsb', readOnly: false, nbLabel: '' });
  let done = 0;
  try {
    for (const job of [...jobs].sort((x, y) => chapIdx(x.b, x.c) - chapIdx(y.b, y.c))) {
      const p = new ChapterPage(job.b, job.c);
      await p.load();
      box.append(p.el);
      st.k = 1;   // again for each page: a layout() during the awaits (e.g. a panel closing) resets the scale
      try { p.render(); await fn(p, job); p.dirty = true; await p.save(); } finally { p.el.remove(); }
      if (++done % 40 === 0) toast(`Importing… ${done} of ${jobs.length} chapters`);
    }
  } finally {
    Object.assign(st, { k: keep.k, nb: keep.nb, nbTr: keep.nbTr, readOnly: keep.ro, nbLabel: keep.nbLabel });
    box.remove();
  }
}

// Before an import: save open pages, close any note, keep a restore point.
export async function beforeImport(what) {
  const [{ saveAll }, { closeNote }, { snapshot }] = await Promise.all([import('./viewer.js'), import('./notes.js'), import('./backup.js')]);
  await saveAll(); closeNote();
  await snapshot('Before ' + what, 'pre-' + new Date().toISOString().slice(0, 19));   // to the second: two quick edits keep both
}

// Add sticky notes [{b, c, v, id, t}] to the main notebook (one already there is skipped).
export async function addNotes(notes) {
  const work = new Map(), counts = { hl: 0, notes: 0, dup: 0, miss: [] };
  for (const { b, c, v, id, t } of notes) { const k = chapIdx(b, c); if (!work.has(k)) work.set(k, { b, c, hl: [], notes: [] }); work.get(k).notes.push({ id, v, t }); }
  await eachChapterOffscreen([...work.values()], (p, job) => addOliveTree(p, job, counts));
  await (await import('./viewer.js')).reload();
  return counts.notes;
}

// What's new on this chapter from the Olive Tree export.
function addOliveTree(p, job, counts) {
  {
    const have = new Set(p.strokes.map(s => s.ot).filter(Boolean)), haveN = new Set(p.notes.map(n => n.id));
    const w = HL_WIDTHS[1], dx = offX('t');
    for (const h of job.hl) {
      if (have.has(h.id)) { counts.dup++; continue; }
      const runs = lineRuns(p, h.v0, h.v1);
      if (!runs.length) { counts.miss.push(`${refName(job.b, job.c)}:${h.v0}`); continue; }
      let added = 0;
      for (const l of runs) {
        const y = r1(l.y), x0 = r1(l.x0 - dx + 3), x1 = r1(Math.max(l.x1 - dx - 3, l.x0 - dx + 4));
        // The same verse highlighted twice in Olive Tree: don't stack a second stroke (it would look darker).
        if (p.strokes.some(o => o.t === 'hl' && o.c === h.color && Math.abs(o.bb[1] - y) < 3 && Math.abs(o.bb[3] - y) < 3 && o.bb[0] <= x0 + 2 && o.bb[2] >= x1 - 2)) continue;
        const s = { t: 'hl', z: 't', c: h.color, w, p: [x0, y, 0.5, x1, y, 0.5], ot: h.id };
        s.bb = bbox(s.p); s.a = p.anchorAt(y);
        p.strokes.push(s); added++;
      }
      if (added) counts.hl++; else counts.dup++;
    }
    for (const n of job.notes) {
      if (haveN.has(n.id)) { counts.dup++; continue; }
      const vy = p.vy[n.v] ?? p.vy[Object.keys(p.vy).filter(v => +v <= n.v).pop()] ?? 40, y = r1(vy - 6);
      // Stack beside notes already at this height, from the text side of the margin outward.
      const near = p.notes.filter(o => (o.z || 'm') === 'm' && Math.abs(o.y + p.dyOf(o) - y) < ICON).length;
      const x = r1(Math.max(ZONE.m[0], ZONE.m[1] - ICON - 4 - near * (ICON + 6)));
      p.notes.push({ id: n.id, z: 'm', x, y, a: p.anchorAt(y + ICON / 2), t: n.t, s: [], h: 700 });
      counts.notes++;
    }
  }
}

export async function importOliveTree(file) {
  const rows = parseCsv(await file.text());
  if (!rows.length || !('reference_start' in rows[0]) || !('type' in rows[0])) throw new Error("this doesn't look like an Olive Tree notes export (CSV)");
  const { work, tags, ribbons, skipped } = plan(rows);
  const nHl = [...work.values()].reduce((a, j) => a + new Set(j.hl.map(h => h.id)).size, 0), nNotes = [...work.values()].reduce((a, j) => a + j.notes.length, 0);
  if (!(await ask(`Import from Olive Tree into your main notebook (BSB): ${nHl} highlights, ${nNotes} notes, ${new Set(tags.map(t => t.t)).size} tags and ${ribbons.length} ribbons across ${work.size} chapters? Anything already imported from this file is skipped. A restore point is saved first.`, { ok: 'Import' }))) return null;

  await beforeImport('Olive Tree import');
  const counts = { hl: 0, notes: 0, dup: 0, miss: [] };
  await eachChapterOffscreen([...work.values()], (p, job) => addOliveTree(p, job, counts));

  // Tags (union per verse) and ribbons / color names.
  if (tags.length) {
    const all = (await getMeta('_tags')) || {};
    for (const { b, c, v, t } of tags) { const k = `${B[b].code}.${c + 1}.${v}`; all[k] = [...new Set([...(all[k] || []), t])].sort(); }
    await putMeta('_tags', all); await loadTags();
  }
  let ribAdded = 0;
  for (const [i, r] of ribbons.entries()) {
    const name = `Olive Tree ${refName(r.b, r.c)}:${r.v}`;
    if (marks.ribbons.some(x => x.name === name)) continue;
    marks.ribbons.push({ name, color: RIBBON_COLORS[i % RIBBON_COLORS.length], b: r.b, c: r.c, v: r.v, at: Date.now() }); ribAdded++;
  }
  for (const j of work.values()) for (const h of j.hl) if (h.name && !marks.colors[h.color]) marks.colors[h.color] = h.name;
  saveMarks();
  await (await import('./viewer.js')).reload();
  emit('imported');
  return { ...counts, ribbons: ribAdded, tags: new Set(tags.map(t => t.t)).size, skipped };
}
