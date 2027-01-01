// Side by side: two passages at once (e.g. Romans 3 and Galatians 2, or John 3 in the BSB and the NIV), each with
// its own reference, translation and chapter arrows. Full screen; on narrow screens the two stack top and bottom.
// Read-only text (your ink stays on the page); "Open on page" jumps the Bible there. Opened from the Study panel
// header (⇆) and from each cross-reference (⇆). Remembers the last two passages in localStorage "ib.cmp".
// Live translations follow the same rules as the Parallel tab: fetched live, never saved, credit shown.
import { $, B, st, esc, refName, show, emit } from './core.js';
import { translations, shownTranslations, chapterVerses, textAttrs } from './translations.js';
import { viaHtml, keptNote } from './apibible.js';
import { parseRef } from './search.js';
import { open } from './viewer.js';

const modal = $('#cmp');
let panes = [];                          // [{b, c, v, v2, tr}, {...}]

const save = () => { localStorage.setItem('ib.cmp', JSON.stringify(panes)); emit('viewChange'); };
export const compareState = () => ({ p: panes, t: panes.map(label).join(' ⇆ ') });      // tabs.js
const label = p => `${refName(p.b, p.c)}${p.v ? ':' + p.v + (p.v2 && p.v2 !== p.v ? '–' + p.v2 : '') : ''}`;

// "Rom 3:21-26", "Gal 2", "jn 3:16" -> {b, c, v, v2} or null.
export function parseRange(q) {
  const m = String(q || '').trim().match(/^(.*?)(?:\s*[-–—]\s*(\d+))?$/);
  const r = m && parseRef(m[1]);
  if (!r) return null;
  const v2 = r.v && m[2] ? Math.max(r.v, +m[2]) : r.v;
  return { b: r.b, c: r.c, v: r.v || null, v2: v2 || null };
}

// left/right: {b, c, v, v2?, tr?}. Anything missing comes from the last time (or the notebook's translation).
export function openCompare(left, right) {
  let last = [];
  try { last = JSON.parse(localStorage.getItem('ib.cmp')) || []; } catch (e) { }
  const tr0 = translations().some(t => t.id === st.nbTr) ? st.nbTr : 'bsb';
  const fill = (p, i) => {
    const q = p || last[i] || left || { b: 42, c: 2, v: 16 };
    const tr = (p && p.tr) || (last[i] && last[i].tr) || tr0;
    return { b: q.b, c: q.c, v: q.v || null, v2: q.v2 || q.v || null, tr: translations().some(t => t.id === tr) ? tr : 'bsb' };
  };
  panes = [fill(left, 0), fill(right, 1)];
  save();
  show('cmp');
  draw();
}

function draw() {
  const opts = id => shownTranslations(id).map(t => `<option value="${t.id}"${t.id === id ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  $('#cmpBody').innerHTML = panes.map((p, i) => `<section class="cpane" data-i="${i}">
      <div class="cbar"><button class="mini cprev" title="Previous chapter">‹</button>
        <input class="cref" value="${esc(label(p))}" enterkeyhint="go" title="Type a passage (e.g. Romans 3:21-26) and press Enter">
        <button class="mini cnext" title="Next chapter">›</button>
        <select class="ctr" title="Translation">${opts(p.tr)}</select>
        <button class="mini cgo" title="Show this passage on the page">Open on page</button></div>
      <div class="ctext"><p class="fine">Loading…</p></div></section>`).join('');
  $('#cmpBody').querySelectorAll('.cpane').forEach(el => {
    const i = +el.dataset.i, p = () => panes[i];
    const set = np => { panes[i] = { ...p(), ...np }; save(); draw(); };
    const go = () => {
      const r = parseRange(el.querySelector('.cref').value);
      if (r) set(r); else el.querySelector('.cref').classList.add('bad');
    };
    el.querySelector('.cref').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    el.querySelector('.cref').onchange = go;
    el.querySelector('.cref').oninput = e => e.target.classList.remove('bad');
    el.querySelector('.ctr').onchange = e => set({ tr: e.target.value });
    const step = d => {
      let { b, c } = p(); c += d;
      if (c < 0) { if (b === 0) return; b--; c = B[b].ch.length - 1; }
      else if (c >= B[b].ch.length) { if (b === B.length - 1) return; b++; c = 0; }
      set({ b, c, v: null, v2: null });
    };
    el.querySelector('.cprev').onclick = () => step(-1);
    el.querySelector('.cnext').onclick = () => step(1);
    el.querySelector('.cgo').onclick = () => { show('cmp', false); open(p().b, p().c, p().v || undefined); };
    fill(el, p());
  });
}

async function fill(el, p) {
  const box = el.querySelector('.ctext'), t = translations().find(x => x.id === p.tr) || { name: p.tr };
  let r;
  try { r = await chapterVerses(p.tr, p.b, p.c); }
  catch (e) { box.innerHTML = `<p class="fine">${t.src === 'local' ? `Couldn't load the ${esc(t.name)} (each book downloads the first time you open it; it needs internet once).` : esc(e.message)}</p>`; return; }
  if (!el.isConnected) return;                       // redrawn while loading
  const vs = Object.keys(r.verses).map(Number).sort((a, b) => a - b);
  const inRange = v => p.v && v >= p.v && v <= (p.v2 || p.v);
  box.innerHTML = `<h3>${esc(refName(p.b, p.c))} <span class="fine">${esc(t.name)}</span></h3>` +
    `<div class="cverses" ${textAttrs(p.tr, p.b)}>${vs.map(v => `<span class="cv${inRange(v) ? ' on' : ''}" data-v="${v}"><sup>${v}</sup>${r.verses[v]} </span>`).join('')}</div>` +
    (r.notice ? `<p class="fine">${r.notice}</p>` : '') + (r.copyright ? `<p class="fine">${esc(t.name)}: ${esc(r.copyright)} ${viaHtml(r.src || t.src)} ${keptNote(r)}</p>` : '');
  const first = box.querySelector('.cv.on');
  if (first) box.scrollTop = Math.max(0, first.offsetTop - box.offsetTop - 40);
  else box.scrollTop = 0;
  // Tap a verse number to mark it (and the verses up to a second tap with Shift) without retyping the reference.
  box.querySelectorAll('.cv sup').forEach(s => s.onclick = e => {
    const v = +s.parentElement.dataset.v, i = +el.dataset.i, cur = panes[i];
    panes[i] = e.shiftKey && cur.v ? { ...cur, v: Math.min(cur.v, v), v2: Math.max(cur.v, v) } : { ...cur, v, v2: v };
    save();
    const q = panes[i];
    box.querySelectorAll('.cv').forEach(x => { const n = +x.dataset.v; x.classList.toggle('on', n >= q.v && n <= q.v2); });
    el.querySelector('.cref').value = label(q);
  });
}

// Text size (shared by both sides), like the Gospel synopsis.
const fs = () => +(localStorage.getItem('ib.cmpfs') || 17);
const setFs = v => { v = Math.min(28, Math.max(12, v)); localStorage.setItem('ib.cmpfs', v); $('#cmpBody').style.setProperty('--cmpfs', v + 'px'); };
$('#cmpSmaller').onclick = () => setFs(fs() - 1.5);
$('#cmpBigger').onclick = () => setFs(fs() + 1.5);
$('#cmpSwap').onclick = () => { panes.reverse(); save(); draw(); };
setFs(fs());
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden && !modal.classList.contains('astab') && !e.target.closest('input, select')) show('cmp', false); });
