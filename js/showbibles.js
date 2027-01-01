// Settings → Bibles & keys → Bibles to show: hide the translations you never use from every list (Parallel, Copy, Side by
// side, Parallel Gospels, new notebooks). Synced (marks.trHide). Notebooks already made in a hidden one still open.
import { $, esc, on } from './core.js';
import { marks, saveMarks } from './marks.js';
import { translations, isHidden } from './translations.js';

function render() {
  const box = $('#trShow'); if (!box || $('#menu').hidden) return;
  const all = translations(), n = all.filter(t => isHidden(t.id)).length, had = document.activeElement && document.activeElement.dataset.show;
  box.innerHTML = `<div class="trchips">${all.map(t => t.id === 'bsb' ? '<button class="on" disabled title="Your ink sits on the BSB page, so it always shows">BSB</button>'
    : `<button data-show="${t.id}" class="${isHidden(t.id) ? 'hid' : 'on'}" aria-pressed="${!isHidden(t.id)}" title="${esc(t.full)}">${esc(t.name)}</button>`).join('')}</div>
    <p class="fine">Tap the ones you never use to hide them from every list. Notebooks you already have still open.${n ? ` ${n} hidden. <button class="mini" id="trAll">Show all</button>` : ''}</p>`;
  const set = ids => { marks.trHide = { ids, at: Date.now() }; saveMarks(); };      // 'marks' redraws this and the lists
  box.querySelectorAll('[data-show]').forEach(b => b.onclick = () => {
    const id = b.dataset.show, l = (marks.trHide && marks.trHide.ids) || [];
    set(l.includes(id) ? l.filter(x => x !== id) : [...l, id]);
  });
  if ($('#trAll')) $('#trAll').onclick = () => set([]);
  if (had) { const b = box.querySelector(`[data-show="${had}"]`); if (b) b.focus({ preventScroll: true }); }
}
if ($('#trShow')) {
  new MutationObserver(render).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
  on('marks', render); on('translations', render);
}
