// Import a "Scribble marks" file made by pdf_marks.py from an annotated PDF Bible, into the main notebook (BSB):
//   {app: 'Scribble marks', source, items: [{k: 'hl'|'ul'|'ring', b: 'GEN', c, v, w: [w0, w1], col}],
//    pics: [{b, c, v, dy, w, h, data}]}
//   hl   -> highlighter strokes over those words (one per text line)
//   ul   -> a pen line under those words        ring -> a pen loop around them (one per line)
//   pics -> pictures of your handwriting in the margin beside the verse (stacked so they don't overlap;
//           stored as ink pictures: no frame or shadow). Move or resize them with the Lasso.
// Ids come from each item's contents (strokes s.ot = "pm…", pictures "pm…"), so importing again only adds
// what's new. A restore point is saved first.
import { B, r1, offX, HL_WIDTHS, WIDTHS, ask, emit } from './core.js';
import { bbox } from './geometry.js';
import { putMeta } from './store.js';
import { lineRuns, eachChapterOffscreen, beforeImport } from './olivetree.js';

const hashId = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return 'pm' + (h >>> 0).toString(36); };
const bookIx = Object.fromEntries(B.map((b, i) => [b.code, i]));
const PIC_X = 8, PIC_W = 335;            // pictures sit on the margin's outer side, clear of sticky-note icons

function ellipse(cx, cy, rx, ry, n = 44) {
  const p = [];
  for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * Math.PI * 2.08; p.push(r1(cx + rx * Math.cos(t)), r1(cy + ry * Math.sin(t)), 0.5); }
  return p;
}

function addMarks(p, job, counts) {
  const have = new Set([...p.strokes.map(s => s.ot), ...p.imgs.map(i => i.id)].filter(Boolean));
  const dx = offX('t'), lh = p.lineH || 30;
  for (const it of job.items) {
    if (have.has(it.id)) { counts.dup++; continue; }
    const lines = lineRuns(p, it.v, it.v, it.w);
    if (!lines.length) { counts.miss.push(`${B[job.b].name} ${job.c + 1}:${it.v}`); continue; }
    for (const l of lines) {
      const x0 = r1(l.x0 - dx), x1 = r1(Math.max(l.x1 - dx, l.x0 - dx + 4));
      let s;
      if (it.k === 'hl') {
        const y = r1(l.y);
        if (p.strokes.some(o => o.t === 'hl' && o.c === it.col && Math.abs(o.bb[1] - y) < 3 && Math.abs(o.bb[3] - y) < 3 && o.bb[0] <= x0 + 5 && o.bb[2] >= x1 - 5)) continue;
        s = { t: 'hl', c: it.col, w: HL_WIDTHS[1], p: [r1(x0 + 2), y, 0.5, r1(x1 - 2), y, 0.5] };
      } else if (it.k === 'ul') {
        const y = r1(Math.min(l.bot + 2, l.y + lh * 0.5));
        s = { t: 'pen', c: it.col, w: WIDTHS[1], p: [x0, y, 0.5, x1, y, 0.5] };
      } else {
        s = { t: 'pen', c: it.col, w: WIDTHS[0], p: ellipse((x0 + x1) / 2, l.y, (x1 - x0) / 2 + 9, lh * 0.52) };
      }
      Object.assign(s, { z: 't', ot: it.id });
      s.bb = bbox(s.p); s.a = p.anchorAt((s.bb[1] + s.bb[3]) / 2);
      p.strokes.push(s);
    }
    counts[it.k]++;
  }
  // Pictures: beside their verse, each below the last one so they don't cover each other.
  let floor = 0;
  const pics = job.pics.sort((a, b) => a.v - b.v || a.dy - b.dy);
  for (const pc of pics) {
    if (have.has(pc.id)) { counts.dup++; continue; }
    const k = Math.min(1, PIC_W / pc.w), w = Math.round(pc.w * k), h = Math.round(pc.h * k);
    const vy = p.vy[pc.v] ?? p.vy[Object.keys(p.vy).filter(v => +v <= pc.v).pop()] ?? 60;
    let y = Math.round(Math.max(vy + pc.dy * 0.7, 0));
    for (const im of p.imgs) if ((im.x ?? 0) < PIC_X + w && im.x + im.w > PIC_X && y < im.y + p.dyOf(im) + im.h + 6 && y + h > im.y + p.dyOf(im)) y = Math.max(y, Math.round(im.y + p.dyOf(im) + im.h + 6));
    y = Math.max(y, floor);
    const a = p.anchorAt(y);
    p.imgs.push({ id: pc.id, x: PIC_X, y, w, h, z: 'm', a: a ? { v: +a.v, y: a.y } : undefined, ink: true });
    counts.newPics.push({ id: pc.id, data: pc.data });
    floor = y + h + 6;
    counts.pics++;
  }
}

export async function importPdfMarks(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch { throw new Error("this isn't a marks file (make one with pdf_marks.py; see the README)"); }
  if (j.app !== 'Scribble marks' || !Array.isArray(j.items)) throw new Error("this isn't a Scribble marks file (make one with pdf_marks.py)");
  const work = new Map();
  const at = (code, c) => { const b = bookIx[code]; if (b == null || !B[b].ch[c - 1]) return null; const key = b * 1000 + c - 1; if (!work.has(key)) work.set(key, { b, c: c - 1, items: [], pics: [] }); return work.get(key); };
  let bad = 0;
  for (const it of j.items) { const job = at(it.b, it.c); if (!job) { bad++; continue; } job.items.push({ ...it, id: hashId([it.k, it.b, it.c, it.v, it.w, it.col].join('|')) }); }
  for (const pc of j.pics || []) {
    const job = at(pc.b, pc.c); if (!job) { bad++; continue; }
    let s = pc.data.length + '|'; for (let i = 0; i < pc.data.length; i += 97) s += pc.data[i];
    job.pics.push({ ...pc, id: hashId([pc.b, pc.c, pc.v, s].join('|')) });
  }
  const n = k => j.items.filter(i => i.k === k).length;
  if (!(await ask(`Import marks from ${j.source || 'the PDF'} into your main notebook (BSB): ${n('hl')} highlights, ${n('ul')} underlines, ${n('ring')} circled words and ${(j.pics || []).length} pictures of your handwriting, across ${work.size} chapters? Anything already imported is skipped. A restore point is saved first.`, { ok: 'Import' }))) return null;
  await beforeImport('PDF marks import');
  const counts = { hl: 0, ul: 0, ring: 0, pics: 0, dup: 0, miss: [], newPics: [] };
  await eachChapterOffscreen([...work.values()], async (p, job) => {
    counts.newPics = [];
    addMarks(p, job, counts);
    for (const pc of counts.newPics) await putMeta('_img/' + pc.id, { data: pc.data });   // picture data before the page that shows it
  });
  await (await import('./viewer.js')).reload();
  emit('imported');
  return { ...counts, bad, newPics: undefined };
}
