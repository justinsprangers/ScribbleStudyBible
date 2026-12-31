// A translation's own footnotes ("Or born from above"), shown in a small card on the page. A dot on a verse number
// means there's a note (page.js markFootnotes); tapping that number opens the card. Nothing on the page moves.
import { $, refName, emit, on, esc } from './core.js';
import { pageFor, scroller } from './viewer.js';
import { trById } from './translations.js';
import { linkNote } from './noterefs.js';

const card = document.createElement('div');
card.id = 'fnCard'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Footnote');
document.body.append(card);
let openTop = 0, openLeft = 0;                         // where the page was scrolled when the card opened
const close = () => { card.hidden = true; };
addEventListener('pointerdown', e => { if (!card.hidden && !card.contains(e.target)) close(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) { close(); e.stopPropagation(); } }, true);
// Scrolling closes it, but not the few pixels a fingertip rolls while tapping.
scroller.addEventListener('scroll', () => { if (Math.hypot(scroller.scrollTop - openTop, scroller.scrollLeft - openLeft) > 20) close(); }); addEventListener('resize', close);
for (const ev of ['notebook', 'beforeOpen', 'resized']) on(ev, close);

// Links inside notes ("Cited in Matthew 19:4"): the passage opens in Study's Cross-refs tab, beside the verse the note
// is on (study.js), and the page stays where it is. at(a) = that verse {b, c, v}; from(a) = the Bible's id.
export function wireRefs(root, at, from) {
  root.querySelectorAll('.lref').forEach(a => a.onclick = () => { close(); emit('noteRef', { ...at(a), r: a.dataset.r, from: from(a) }); });
}
// Show verse f's notes, if it has any. -> true when the card opened. studyOpen: no need for the Study button.
export function showNotes(f, studyOpen) {
  const p = pageFor(f.b, f.c), list = p && p.fnotes && p.fnotes[f.v], sup = list && p.verseEl(f.v);
  if (!sup) return false;
  card.innerHTML = `<div class="fnhead"><b>${refName(f.b, f.c)}:${f.v}</b><span>${esc(trById(p.tr).name)} note${list.length > 1 ? 's' : ''}</span></div>` +
    list.map(h => `<p>${linkNote(h, f)}</p>`).join('') + (studyOpen ? '' : '<button class="mini" id="fnStudy">Open in Study</button>');
  wireRefs(card, () => ({ b: f.b, c: f.c, v: f.v }), () => p.tr);
  if (!studyOpen) $('#fnStudy').onclick = () => { close(); emit('verseTap', { ...f, study: true }); };
  card.hidden = false; openTop = scroller.scrollTop; openLeft = scroller.scrollLeft;
  // Under the verse number, or above it when there's more room there; always inside the page area.
  const r = sup.getBoundingClientRect(), s = scroller.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
  const right = Math.min(s.right, innerWidth), bottom = Math.min(s.bottom, innerHeight), below = r.bottom + 10;
  card.style.left = Math.max(8, Math.min(r.left - 16, right - w - 8)) + 'px';
  card.style.top = Math.max(8, below + h <= bottom - 8 || r.top - h - 10 < 8 ? Math.min(below, innerHeight - h - 8) : r.top - h - 10) + 'px';
  return true;
}
