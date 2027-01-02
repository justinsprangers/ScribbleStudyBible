// Pens report pressure differently, so the same width setting can come out thin on one tablet and thick on another.
// Settings → Writing & touch → Match my pens: the good tablet's pen is measured as the model (record "_pen", synced), and the
// other tablet's pen is measured against it. From then on that tablet's pressure is corrected as it's written, so the
// ink itself is right on every device. Also the Pen thickness slider (this tablet only).
//   ib.penMatch = {q: this pen's profile, m: the model's profile}   ib.penModel = when this tablet became the model
//   ib.penThick = percent of the chosen width
// The math is in penmath.js.
import { $, st, r2, on, inkColor, toast } from './core.js';
import { getMeta, putMeta } from './store.js';
import { penD } from './geometry.js';
import { profile, flatPen, correction } from './penmath.js';

const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
let match = null, fix = null, thick = 1, model = null;
function load() {
  match = read('ib.penMatch');
  fix = match && match.q && match.m ? correction(match.q, match.m) : null;
  thick = Math.min(1.5, Math.max(0.3, (+localStorage.getItem('ib.penThick') || 100) / 100));
}
load();
const raw = e => e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5;
export const pressureOf = e => e.pointerType === 'pen' && fix ? fix(raw(e)) : raw(e);
export const penWidth = () => r2(st.width * thick);

// The model from the synced record. A newer model (measured again) updates this tablet's match by itself.
async function loadModel() {
  model = await getMeta('_pen').catch(() => null) || null;
  if (match && model && String(model.q) !== String(match.m)) { match.m = model.q; localStorage.setItem('ib.penMatch', JSON.stringify(match)); load(); }
  if (!mode) render();                                       // not under a line being written
}
on('synced', keys => { if (keys.includes('_pen')) loadModel(); });

// ---- Settings
const box = $('#penBox'), slider = $('#penThick');
let mode = null, strokes = [], cur = null, q = null;   // mode: null | 'model' | 'match' | 'review'
const isModel = () => !!model && localStorage.getItem('ib.penModel') === String(model.at);

const path = (p, w) => `<path d="${penD(p, w)}" fill="${inkColor(st.color.pen)}"/>`;
const mapped = (p, f) => p.map((v, i) => i % 3 === 2 && f ? f(v) : v);
// Drawn at the page's own scale, so a line here is as thick as it will be on the page.
const sheet = (list, w, f, cls = '') => `<svg class="penpad ${cls}">${`<g transform="scale(${st.k})">${list.map(p => path(mapped(p, f), w)).join('')}</g>`}</svg>`;

function sample() {
  const p = [];
  for (let i = 0; i <= 60; i++) p.push(12 + i * 3.4, 20 + Math.sin(i / 4) * 9, 0.35 + 0.2 * Math.sin(i / 7));
  $('#penSample').innerHTML = `<g transform="scale(${st.k})">${path(p, penWidth())}</g>`;
  $('#penThickN').textContent = Math.round(thick * 100) + '%';
}
function render() {
  slider.value = Math.round(thick * 100);
  sample();
  if (mode === 'review') {
    const f = correction(q, model.q);
    box.innerHTML = `<p class="fine"><b>Before</b></p>${sheet(strokes, penWidth(), null, 'still')}<p class="fine"><b>After</b></p>${sheet(strokes, penWidth(), f, 'still')}
      ${flatPen(q) ? '<p class="fine">This pen reports nearly the same pressure however hard you press, so its lines will be the right thickness but more even than your other pen\'s.</p>' : ''}
      <div class="set-btns"><button data-pen="keep">Keep this</button><button data-pen="match">Try again</button><button data-pen="cancel">Cancel</button></div>`;
    return;
  }
  if (mode) {
    box.innerHTML = `<p class="fine">Write this the way you normally write, with the pen: <b>In the beginning was the Word</b></p><svg class="penpad"><g transform="scale(${st.k})"></g></svg>
      <p class="fine" id="penMsg" role="status"></p><div class="set-btns"><button data-pen="done">Done</button><button data-pen="clear">Clear</button><button data-pen="cancel">Cancel</button></div>`;
    wirePad(box.querySelector('.penpad'));
    return;
  }
  const line = isModel() ? 'This tablet\'s pen is the model. On your other tablet, open this same place and tap <i>Match this pen</i>.'
    : match ? 'This pen is matched to your model pen.'
    : model ? 'A model pen is saved. Tap <i>Match this pen</i> to make this one write the same.'
    : 'Start on the tablet whose lines look right: tap <i>Use this pen as the model</i>. Then come here on the other tablet to match it (both signed in to the same account).';
  box.innerHTML = `<p class="fine">${line}</p><div class="set-btns">${model && !isModel() ? `<button data-pen="match">${match ? 'Match again' : 'Match this pen'}</button>` : ''}
    <button data-pen="model">${isModel() ? 'Measure the model again' : 'Use this pen as the model'}</button>${match ? '<button data-pen="off">Stop matching</button>' : ''}</div>`;
}
function wirePad(pad) {
  const g = pad.querySelector('g'), at = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) / st.k, (e.clientY - r.top) / st.k, raw(e)]; };
  let id = null, el = null;
  pad.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.pointerType !== 'pen') { if (id === null) $('#penMsg').textContent = 'Use the pen here, so Scribble can measure it.'; return; }
    if (id !== null) return;
    id = e.pointerId; try { pad.setPointerCapture(id); } catch (x) {}
    $('#penMsg').textContent = '';
    cur = at(e); strokes.push(cur);
    el = document.createElementNS('http://www.w3.org/2000/svg', 'path'); el.setAttribute('fill', inkColor(st.color.pen)); g.append(el);
    el.setAttribute('d', penD(cur, penWidth()));
  });
  pad.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    for (const ev of evs.length ? evs : [e]) { const [x, y, p] = at(ev), n = cur.length; if (Math.hypot(x - cur[n - 3], y - cur[n - 2]) >= 0.8) cur.push(x, y, p); }
    el.setAttribute('d', penD(cur, penWidth()));
  });
  for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { if (e.pointerId === id) id = null; });
}
box.addEventListener('click', async e => {
  const b = e.target.closest('[data-pen]'); if (!b) return;
  const a = b.dataset.pen;
  if (a === 'model' || a === 'match') { mode = a; strokes = []; return render(); }
  if (a === 'clear') { strokes = []; return render(); }
  if (a === 'cancel') { mode = null; return render(); }
  if (a === 'off') { localStorage.removeItem('ib.penMatch'); load(); render(); toast('This pen is no longer matched'); return; }
  if (a === 'done') {
    const ps = strokes.flatMap(p => p.filter((_, i) => i % 3 === 2));
    if (ps.length < 60) { $('#penMsg').textContent = 'A little more, please: write the whole line.'; return; }
    q = profile(ps);
    if (mode === 'match') { mode = 'review'; return render(); }
    const rec = { q, at: Date.now() };
    try { await putMeta('_pen', rec); } catch (x) { $('#penMsg').textContent = 'Couldn\'t save that. Try again.'; return; }
    localStorage.removeItem('ib.penMatch');                  // the model writes as it is
    localStorage.setItem('ib.penModel', String(rec.at));
    model = rec; mode = null; load(); render(); toast('Saved as the model pen');
    return;
  }
  if (a === 'keep') {
    localStorage.setItem('ib.penMatch', JSON.stringify({ q, m: model.q }));
    localStorage.removeItem('ib.penModel');
    mode = null; load(); render(); toast('This pen now matches your model pen');
  }
});
slider.oninput = () => { localStorage.setItem('ib.penThick', slider.value); load(); sample(); };
$('#penThickReset').onclick = () => { localStorage.removeItem('ib.penThick'); load(); render(); };
new MutationObserver(() => { if ($('#menu').hidden) { mode = null; strokes = []; } else loadModel(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
loadModel();
