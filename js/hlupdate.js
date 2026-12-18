// Existing highlights and underlines get their covered words (s.q) measured, so My Stuff can color just
// those words. A chapter does this itself when it's opened (page.fillSpans); this pass does every chapter
// you've marked, off screen, a few seconds after start. It only touches chapters that still need it, so after
// the first run (and once sync has carried the results to your other devices) it finds nothing to do.
import { B, st, toast } from './core.js';
import { allRecords } from './store.js';
import { ChapterPage, needsWords } from './page.js';
import { notebooks } from './notebooks.js';
import { pages } from './viewer.js';

const bookIx = Object.fromEntries(B.map((b, i) => [b.code, i]));
const onText = s => (s.z || ((s.bb[0] + s.bb[2]) / 2 < 340 ? 'm' : 't')) === 't';

export async function updateHighlights() {
  const all = await allRecords(), open = new Set(pages.map(p => p.key)), byNb = new Map();
  for (const [key, r] of Object.entries(all)) {
    if (key[0] === '_' || open.has(key) || !(r.strokes || []).some(s => onText(s) && needsWords(s))) continue;
    const slash = key.indexOf('/'), nbId = slash < 0 ? 'main' : key.slice(0, slash);
    const [code, ch] = key.slice(slash + 1).split('.'), b = bookIx[code], nb = notebooks.find(n => n.id === nbId);
    if (b == null || !nb || !B[b].ch[+ch - 1]) continue;
    if (!byNb.has(nb)) byNb.set(nb, []);
    byNb.get(nb).push({ b, c: +ch - 1 });
  }
  const n = [...byNb.values()].reduce((a, l) => a + l.length, 0);
  if (!n) return 0;
  if (!localStorage.getItem('ib.hlqSnap')) {   // first time: a restore point (Settings → Backups), just in case
    try { const { snapshot } = await import('./backup.js'); await snapshot('Before updating highlights for My Stuff', 'pre-' + new Date().toISOString().slice(0, 16)); } catch (e) { }
    localStorage.setItem('ib.hlqSnap', '1');
  }
  // Built off screen at scale 1. The app's notebook and zoom are swapped only for the instant a page is made or
  // laid out (no awaits in between), so you can keep reading and writing while this runs.
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:-30000px;top:0;width:1080px';
  document.body.append(box);
  let done = 0;
  try {
    for (const [nb, jobs] of byNb) for (const { b, c } of jobs) {
      try {
        const keep = { nb: st.nb, nbTr: st.nbTr, readOnly: st.readOnly, nbLabel: st.nbLabel };
        Object.assign(st, { nb: nb.id, nbTr: nb.tr, readOnly: false, nbLabel: '' });
        let p; try { p = new ChapterPage(b, c); } finally { Object.assign(st, keep); }
        await p.load();
        if (pages.some(q => q.key === p.key)) continue;     // opened meanwhile: that page measures its own
        box.append(p.el);
        const k = st.k; st.k = 1;
        try { p.render(); } finally { st.k = k; }
        p.el.remove();
        if (p.dirty) { await p.save(); done++; }
      } catch (e) { console.warn('Highlight update skipped', nb.name, B[b].name, c + 1, e); }   // e.g. a translation that needs internet
      if (done && done % 40 === 0) toast(`Updating highlights for My Stuff… ${done} of ${n} chapters`);
    }
  } finally { box.remove(); }
  if (done >= 20) toast(`Updated ${done} chapters of highlights for My Stuff`);
  return done;
}
