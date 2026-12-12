// Print / Save as PDF: chapters of the current notebook with your ink, text boxes, sticky-note markers and
// bookmark tabs, laid out to the paper's width. Optionally the sticky notes' contents (typed text and
// handwriting) after each chapter, numbered to match the markers on the page. Always printed in light colors.
// Opened from Settings (⚙) and with Ctrl+P. Uses the browser's print dialog: pick "Save as PDF" there.
// Pages are fresh ChapterPage copies built off screen at scale 1 (measure() divides by st.k), then removed.
import { $, B, st, refName, esc, show, toast } from './core.js';
import { ChapterPage } from './page.js';
import { here } from './viewer.js';
import { makePath, strokeD } from './geometry.js';

const MAX = 40;                          // chapters per print (a whole long book would take a while)
let printing = false;

export function openPrint() {
  const h = here() || { b: 42, c: 0 };
  const b = h.b, n = B[b].ch.length;
  $('#prBook').textContent = B[b].name;
  $('#prBook').dataset.b = b;
  for (const id of ['#prFrom', '#prTo']) { $(id).max = n; $(id).value = h.c + 1; }
  $('#prRange').textContent = n > 1 ? `of ${n}` : '';
  $('#prNotes').checked = localStorage.getItem('ib.prNotes') !== '0';
  $('#prBreak').checked = localStorage.getItem('ib.prBreak') !== '0';
  $('#prRO').hidden = !st.readOnly;
  show('printSheet');
}

$('#prAll').onclick = () => { $('#prFrom').value = 1; $('#prTo').value = $('#prTo').max; };
$('#prGo').onclick = async () => {
  const b = +$('#prBook').dataset.b, n = B[b].ch.length;
  let a = Math.min(n, Math.max(1, +$('#prFrom').value || 1)), z = Math.min(n, Math.max(1, +$('#prTo').value || a));
  if (z < a) [a, z] = [z, a];
  if (z - a + 1 > MAX) { z = a + MAX - 1; toast(`Printing ${MAX} chapters at a time: ${B[b].name} ${a}–${z}.`); }
  localStorage.setItem('ib.prNotes', $('#prNotes').checked ? '1' : '0');
  localStorage.setItem('ib.prBreak', $('#prBreak').checked ? '1' : '0');
  show('printSheet', false);
  await printChapters(b, a - 1, z - 1, { notes: $('#prNotes').checked, breaks: $('#prBreak').checked });
};

export async function printChapters(b, c0, c1, opt = {}) {
  if (printing) return;
  printing = true;
  document.getElementById('printDoc')?.remove();
  const doc = document.createElement('div');
  doc.id = 'printDoc';
  if (opt.breaks) doc.classList.add('breaks');
  document.body.append(doc);
  if (c1 > c0) toast('Getting the pages ready…');
  const k = st.k, dark = st.dark;
  try {
    const pages = [];
    for (let c = c0; c <= c1; c++) { const p = new ChapterPage(b, c); await p.load(); pages.push(p); }
    st.k = 1; st.dark = false;                          // measure in page units; ink in its real (light) colors
    try {
      for (const p of pages) {
        doc.append(p.el);
        p.render();
        p.el.querySelectorAll('.grip').forEach(g => g.remove());
        if (opt.notes) {
          const notes = p.notes.filter(n => (n.t || '').trim() || (n.s || []).length);
          // Number the markers on the page to match the list below it.
          [...p.noteL.children].forEach((icon, i) => { const n = p.notes[i]; const j = notes.indexOf(n); if (j >= 0) icon.insertAdjacentHTML('beforeend', `<span class="pnum">${j + 1}</span>`); });
          if (notes.length) doc.append(noteList(p, notes));
        }
      }
    } finally { st.k = k; st.dark = dark; }
    const theme = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme = 'light';
    const done = () => {
      document.documentElement.dataset.theme = theme;
      doc.remove(); printing = false;
      removeEventListener('afterprint', done);
    };
    addEventListener('afterprint', done);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // let fonts/layout settle
    await Promise.all(pages.map(p => p.imgsReady));   // pictures load from storage
    window.print();
  } catch (e) {
    doc.remove(); printing = false; st.k = k; st.dark = dark;
    toast('Couldn\'t prepare the pages: ' + e.message);
  }
}

// The chapter's sticky notes: number, verse, typed text, then the handwriting.
function noteList(p, notes) {
  const box = document.createElement('div');
  box.className = 'pnotes';
  box.innerHTML = `<h3>Sticky notes · ${esc(refName(p.b, p.c))}</h3>`;
  notes.forEach((n, i) => {
    const item = document.createElement('div');
    item.className = 'pnote';
    item.innerHTML = `<b>${i + 1}.</b> <span class="fine">${n.a ? `verse ${n.a.v}` : ''}</span>${(n.t || '').trim() ? `<div class="pt">${esc(n.t.trim()).replace(/\n/g, '<br>')}</div>` : ''}`;
    if ((n.s || []).length) {
      const h = Math.max(40, n.h || Math.max(...n.s.map(s => s.bb ? s.bb[3] : 0)) + 20);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `0 0 600 ${h}`); svg.setAttribute('class', 'ph');
      for (const s of n.s) { const el = makePath(s); el.setAttribute('d', strokeD(s)); (s.t === 'hl' ? svg.prepend(el) : svg.append(el)); }
      item.append(svg);
    }
    box.append(item);
  });
  return box;
}

// Ctrl+P opens the options instead of printing the screen (which would print the toolbar and one screenful).
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p' && !printing) { e.preventDefault(); openPrint(); }
});
$('#printBtn').onclick = () => { show('menu', false); openPrint(); };
