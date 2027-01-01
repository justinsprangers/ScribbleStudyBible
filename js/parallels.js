// Gospel synopsis (the GospelParallels tool, built in): the same event in Matthew, Mark, Luke and John
// side by side, with shared and unique wording highlighted.
//   Passages  texts/parallels.json (build_parallels.py, from the GospelParallels project's pericopes.txt)
//   Text      your notebook's translation by default; any other, or the Greek (texts/words, from the
//             Berean tables: matched by Strong's number, so different forms of a word still match)
//   Highlight Shared (in every column / in some) or Unique (only one Gospel); tap a word to trace it
// The Study panel's Gospels tab shows the passage you're reading in columns side by side (they wrap to
// 2×2 or a stack only when the panel is too narrow); "All passages" opens the synopsis window, always in
// its full layout (passage list + columns); its Full screen button only hides the rest of the screen.
import { $, B, st, esc, show, on, emit } from './core.js';
import { chapterVerses, translations, shownTranslations, trById, langOf } from './translations.js';
import { verseWords, parsing } from './words.js';
import { parseRef } from './search.js';

const MT = B.findIndex(b => b.code === 'MAT');
const GOSPELS = [0, 1, 2, 3].map(i => MT + i);
const NAMES = ['Matthew', 'Mark', 'Luke', 'John'];
export const isGospel = b => b >= MT && b < MT + 4;
let table = null;
const load = () => table || (table = fetch('texts/parallels.json').then(r => r.json()).catch(e => { table = null; throw e; }));

// Same matching rules as the GospelParallels tool.
const STOP = new Set(('a an and are as at be been but by for from had has have he her him his i if in into is it its ' +
  'me my not of on or our she so that the their them then there they this to was we were what when which who will ' +
  'with you your yours am do did does all no nor us one also because up out said says say about can go came some ' +
  'these those now after before would could should may might must shall let any how why where over down just ' +
  'unto ye thee thou thy hath doth shalt art').split(' '));
const GSTOP = new Set([3588, 2532, 1161, 846, 1722, 1519, 3754, 1063, 3361, 3756, 3739, 1537, 575, 4314, 1909, 1473, 4771, 5210, 2249,
  1223, 3326, 5259, 4012, 3844, 2443, 5613, 3767, 235, 1437, 1487, 2228, 3303, 5037, 1510, 3778, 5101, 5100, 1438, 302, 3762, 3383]);
function norm(w) {
  w = w.toLowerCase().replace(/[’‘]/g, "'").replace(/^'+|'+$/g, '').replace(/'s$/, '');
  if (w.length > 4 && /s$/.test(w) && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  return w;
}

const pref = (k, d) => localStorage.getItem('ib.gp' + k) || d;
const state = { tr: pref('Tr', 'auto'), hl: pref('Hl', 'shared') };
const setPref = (k, v) => { state[k.toLowerCase()] = v; localStorage.setItem('ib.gp' + k, v); };
const textId = () => state.tr === 'auto' ? st.nbTr : state.tr;
const textName = id => id === 'grk' ? 'Greek' : trById(id).name;

const inRange = (r, c, v) => (c > r[0] || (c === r[0] && v >= r[1])) && (c < r[2] || (c === r[2] && v <= r[3]));
const label = r => r[0] === r[2] ? (r[1] === r[3] ? `${r[0]}:${r[1]}` : `${r[0]}:${r[1]}–${r[3]}`) : `${r[0]}:${r[1]}–${r[2]}:${r[3]}`;
const refs = rs => rs.map(label).join('; ');
// Paragraph starts, borrowed from the BSB for every text (as the GospelParallels tool does).
function paraStarts(b, c) {
  const s = new Set();
  for (const [k, h] of B[b].ch[c] || []) if (k !== 'h') { const m = h.match(/data-v="(\d+)"/); if (m) s.add(+m[1]); }
  return s;
}

function lastVerse(b, c) {
  let n = 0;
  for (const [, h] of B[b].ch[c] || []) for (const m of h.matchAll(/data-v="(\d+)"/g)) n = Math.max(n, +m[1]);
  return n;
}

// One Gospel's account: html with each verse number, in paragraphs.
async function account(g, rs, id) {
  const b = GOSPELS[g], copy = new Set();
  let html = '';
  for (const r of rs) {
    if (rs.length > 1) html += `<div class="rng">${NAMES[g]} ${label(r)}</div>`;
    let blk = '';
    for (let c = r[0]; c <= r[2]; c++) {
      const v1 = c === r[0] ? r[1] : 1, v2 = c === r[2] ? r[3] : 999, paras = paraStarts(b, c - 1);
      let verses;
      if (id === 'grk') {
        verses = {};
        const max = Math.min(v2, lastVerse(b, c - 1));
        for (let v = v1; v <= max; v++) {
          const ws = await verseWords(b, c - 1, v);
          if (!ws.length) continue;
          verses[v] = ws.map((w, i) => [w, i]).sort((x, y) => x[0][1] - y[0][1])
            .map(([w, i]) => `<span class="w gw" data-k="${w[5]}" data-r="${b}.${c - 1}.${v}.${i}">${esc(w[2])}</span>`).join(' ');
        }
      } else {
        const r2 = await chapterVerses(id, b, c - 1);
        if (r2.copyright) copy.add(r2.copyright);
        verses = r2.verses;
      }
      for (const v of Object.keys(verses).map(Number).sort((x, y) => x - y)) {
        if (v < v1 || v > v2) continue;
        if (paras.has(v) && blk) { html += `<p>${blk}</p>`; blk = ''; }
        blk += `<sup>${v === v1 && c !== r[0] || v === 1 ? `${c}:${v}` : v}</sup>${verses[v]} `;
      }
    }
    if (blk) html += `<p>${blk}</p>`;
  }
  return { g, rs, html, copy };
}

// Wrap English words in spans and mark shared/unique ones across the columns.
function wrapWords(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest('sup,.rng,.w') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const parts = n.nodeValue.split(/([A-Za-z][A-Za-z'’]*)/);
    if (parts.length < 2) continue;
    const frag = document.createDocumentFragment();
    parts.forEach((s, k) => {
      if (k % 2) { const sp = document.createElement('span'); sp.className = 'w'; sp.dataset.k = norm(s); sp.textContent = s; frag.append(sp); }
      else if (s) frag.append(document.createTextNode(s));
    });
    n.parentNode.replaceChild(frag, n);
  }
}
function highlight(container, greek) {
  const cols = [...container.querySelectorAll('.gptext')];
  if (!greek) cols.forEach(wrapWords);
  const sets = cols.map(el => new Set([...el.querySelectorAll('.w')].map(s => s.dataset.k)));
  const n = sets.length;
  if (n > 1) for (const el of cols) for (const sp of el.querySelectorAll('.w')) {
    const k = sp.dataset.k;
    if (!k || (greek ? GSTOP.has(+k.slice(1)) : (STOP.has(k) || k.length < 2))) continue;
    const cnt = sets.reduce((a, s) => a + (s.has(k) ? 1 : 0), 0);
    sp.classList.add(cnt === n ? 'sa' : cnt >= 2 ? 'ss' : 'uq');
  }
  container.classList.remove('hl-shared', 'hl-unique');
  if (state.hl !== 'off') container.classList.add('hl-' + state.hl);
  return n;
}
function legend(n, greek) {
  if (n < 2 || state.hl === 'off') return greek ? 'Tap a Greek word for its parsing.' : '';
  return (state.hl === 'shared'
    ? `<span class="lg sa">in every Gospel</span>${n > 2 ? ' <span class="lg ss">in some</span>' : ''}`
    : '<span class="lg uq">only in this Gospel</span>') + ` · Tap a word to trace it${greek ? ' (matched by dictionary form; tap again for parsing)' : ''}.`;
}

// Controls shared by the tab and the full view.
function controls() {
  const id = textId(), trs = shownTranslations(state.tr);
  return `<select class="gptr" title="Text">
      <option value="auto"${state.tr === 'auto' ? ' selected' : ''}>Notebook (${esc(trById(st.nbTr).name)})</option>
      ${trs.map(t => `<option value="${t.id}"${state.tr === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}
      <option value="grk"${state.tr === 'grk' ? ' selected' : ''}>Greek</option></select>
    <select class="gphl" title="Highlight">
      <option value="shared"${state.hl === 'shared' ? ' selected' : ''}>Shared words</option>
      <option value="unique"${state.hl === 'unique' ? ' selected' : ''}>Unique words</option>
      <option value="off"${state.hl === 'off' ? ' selected' : ''}>No highlight</option></select>`;
}
function bindControls(el, redraw) {
  el.querySelector('.gptr').onchange = e => { setPref('Tr', e.target.value); redraw(); };
  el.querySelector('.gphl').onchange = e => { setPref('Hl', e.target.value); redraw(); };
}

// Tap a word: trace it across the columns; a Greek word also shows its parsing.
const tip = document.createElement('div'); tip.className = 'gptip'; tip.hidden = true; document.body.append(tip);
document.addEventListener('pointerdown', e => { if (!e.target.closest('.gptip, .gw')) tip.hidden = true; });
async function wordTapIn(container, e) {
  const w = e.target.closest('.w'); if (!w) return;
  const on = !w.classList.contains('fx');
  container.querySelectorAll('.w.fx').forEach(s => s.classList.remove('fx'));
  if (on) container.querySelectorAll(`.w[data-k="${CSS.escape(w.dataset.k)}"]`).forEach(s => s.classList.add('fx'));
  if (!w.classList.contains('gw')) return;
  const [b, c, v, i] = w.dataset.r.split('.').map(Number), row = (await verseWords(b, c, v))[i], pm = await parsing();
  tip.innerHTML = `<div class="gk">${esc(row[2])}</div><div class="tl">${esc(row[3])}</div>` +
    (row[0] ? `<div>“${esc(row[0])}”</div>` : '') + `<div class="ps">${esc((pm[row[4]] || row[4] || '').replace(/ \| /g, ' + '))}</div>` +
    (row[5] ? `<div class="ps">Strong's ${row[5]} · <button class="mini" id="gpStudy">Word study</button></div>` : '');
  tip.hidden = false;
  const r = w.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = Math.min(Math.max(8, r.left), innerWidth - tw - 8) + 'px';
  tip.style.top = (r.bottom + th + 8 > innerHeight ? r.top - th - 6 : r.bottom + 6) + 'px';
  const sb = tip.querySelector('#gpStudy');
  if (sb) sb.onclick = () => { tip.hidden = true; show('gpWide', false); emit('wordStudy', { b, c, v, row: i }); };
}

// Find the passages that contain a verse, in the gospel it's in.
const hitsFor = (all, b, c, v) => all.map((p, i) => [p, i]).filter(([p]) => p.r[b - MT].some(r => inRange(r, c + 1, v)));

// ---- Study panel tab (stacked; follows the verse you're reading)
export async function renderGospels(el, f, idx, nav) {
  if (!isGospel(f.b)) { el.innerHTML = '<p class="fine">Gospel parallels are for Matthew, Mark, Luke and John. Open one of the Gospels, or open <button class="mini" id="gpOpen">All passages ⤢</button> to browse every passage side by side.</p>'; el.querySelector('#gpOpen').onclick = () => openSynopsis(0); return; }
  el.innerHTML = '<p class="fine">Loading…</p>';
  const all = await load(), g = f.b - MT;
  const hits = hitsFor(all, f.b, f.c, f.v);
  if (!hits.length) { el.innerHTML = '<p class="fine">This verse isn\'t in the parallels table.</p>'; return; }
  const [p, pi] = hits[Math.min(idx || 0, hits.length - 1)];
  const id = textId(), greek = id === 'grk';
  let accs;
  try { accs = await Promise.all(p.r.map((rs, i) => rs.length ? account(i, rs, id) : null)); }
  catch (e) { el.innerHTML = `<p class="fine">${esc(e.message || "Couldn't load this text.")}</p>`; return; }
  accs = accs.filter(Boolean);
  el.innerHTML = `<div class="gphead"><button class="mini" id="gpPrev" title="Previous passage">‹</button>
      <div><div class="fine">${esc(p.s)}</div><b>${esc(p.t)}</b></div>
      <button class="mini" id="gpNext" title="Next passage">›</button></div>
    ${hits.length > 1 ? `<p class="fine">This verse is in ${hits.length} passages: ${hits.map(([h], j) => `<button class="mini gpalt${j === (idx || 0) ? ' on' : ''}" data-j="${j}">${esc(h.t)}</button>`).join(' ')}</p>` : ''}
    ${p.n ? `<p class="fine">${esc(p.n)}</p>` : ''}
    <div class="gpctl">${controls()}<button class="mini" id="gpOpen" title="Browse and search all 248 passages, side by side">All passages ⤢</button></div>
    <p class="fine gplegend"></p>
    <div class="gpstack gpcols gpauto">${accs.map(a => `<section class="gpcol g${a.g}${a.g === g ? ' here' : ''}"><button class="cref" data-g="${a.g}" title="Go there in the Bible">${NAMES[a.g]} <small>${refs(a.rs)}</small></button><div class="gptext${greek ? ' greek' : ''}" lang="${greek ? 'grc' : langOf(id, GOSPELS[a.g])}">${a.html}</div></section>`).join('')}</div>
    <p class="fine">${accs.length > 1 ? '' : `Only in ${NAMES[g]}. `}${esc(textName(id))}${[...new Set(accs.flatMap(a => [...a.copy]))].map(t => ' · ' + esc(t)).join('')}.</p>`;
  const stack = el.querySelector('.gpstack');
  el.querySelector('.gplegend').innerHTML = legend(highlight(stack, greek), greek);
  stack.addEventListener('click', e => wordTapIn(stack, e));
  bindControls(el, () => nav.redraw());
  el.querySelectorAll('.cref').forEach(b => b.onclick = () => { const a = accs.find(x => x.g === +b.dataset.g); nav.go(GOSPELS[a.g], a.rs[0][0] - 1, a.rs[0][1]); });
  el.querySelectorAll('.gpalt').forEach(b => b.onclick = () => nav.alt(+b.dataset.j));
  const step = d => { for (let i = pi + d; i >= 0 && i < all.length; i += d) if (all[i].r[g].length) { const r = all[i].r[g][0]; return nav.go(f.b, r[0] - 1, r[1]); } };
  el.querySelector('#gpPrev').onclick = () => step(-1);
  el.querySelector('#gpNext').onclick = () => step(1);
  el.querySelector('#gpOpen').onclick = () => openSynopsis(pi);
}

// ---- Full synopsis (columns), any passage
let cur = 0, navGo = null;
export function setSynopsisNav(go) { navGo = go; }
// Tabs (tabs.js): the passage shown, and the one nearest a place in the Bible.
export const synopsisState = () => ({ i: cur, t: table && Array.isArray(loaded) ? loaded[cur].t : '' });
export async function synopsisAt(b, c, v) {
  if (!isGospel(b)) return cur;
  const all = await load(), hit = f => all.findIndex(p => p.r[b - MT].some(f));
  const i = hit(x => inRange(x, c + 1, v || 1));
  return i >= 0 ? i : Math.max(0, hit(x => x[0] <= c + 1 && c + 1 <= x[2]));
}
let loaded = null;
export async function openSynopsis(i) {
  cur = i; show('gpWide');
  wide.classList.add('full');                     // always the full layout: passage list + columns
  if (innerWidth <= 900) wide.classList.add('noside');
  await drawSynopsis();
}
async function drawSynopsis() {
  const all = loaded = await load(), p = all[cur], id = textId(), greek = id === 'grk';
  const body = $('#gpWideBody');
  emit('viewChange');
  let sect = '', opts = '';
  all.forEach((x, i) => { if (x.s !== sect) { opts += `${sect ? '</optgroup>' : ''}<optgroup label="${esc(x.s)}">`; sect = x.s; } opts += `<option value="${i}"${i === cur ? ' selected' : ''}>${esc(x.t)}</option>`; });
  body.innerHTML = `<div class="gpbar"><button class="mini" id="gwPrev" title="Previous passage (←)">‹</button>
      <select id="gwPick">${opts}</optgroup></select>
      <button class="mini" id="gwNext" title="Next passage (→)">›</button>
      <input id="gwFind" type="search" placeholder="Find: a story, Mark 4:35, &quot;son of man&quot;">
      ${controls()}</div>
    <h2 class="gwtitle">${esc(p.t)}</h2>
    <div class="fine">${esc(p.s)}${p.n ? ' · ' + esc(p.n) : ''}</div>
    <p class="fine gplegend"></p><div class="gpcols"><p class="fine">Loading…</p></div>`;
  $('#gwPick').onchange = e => { cur = +e.target.value; drawSynopsis(); };
  $('#gwPrev').onclick = () => { if (cur > 0) { cur--; drawSynopsis(); } };
  $('#gwNext').onclick = () => { if (cur < all.length - 1) { cur++; drawSynopsis(); } };
  $('#gwFind').onkeydown = e => { if (e.key === 'Enter') find(all, e.target.value); };
  bindControls(body, drawSynopsis);
  drawList(all);
  let accs;
  try { accs = (await Promise.all(p.r.map((rs, i) => rs.length ? account(i, rs, id) : null))).filter(Boolean); }
  catch (e) { body.querySelector('.gpcols').innerHTML = `<p class="fine">${esc(e.message || "Couldn't load this text.")}</p>`; return; }
  if (all[cur] !== p) return;
  const cols = body.querySelector('.gpcols');
  cols.style.gridTemplateColumns = `repeat(${accs.length}, minmax(200px, 1fr))`;
  cols.innerHTML = accs.map(a => `<section class="gpcol g${a.g}"><button class="cref" data-g="${a.g}" title="Go there in the Bible">${NAMES[a.g]} <small>${refs(a.rs)}</small></button><div class="gptext${greek ? ' greek' : ''}" lang="${greek ? 'grc' : langOf(id, GOSPELS[a.g])}">${a.html}</div></section>`).join('');
  body.querySelector('.gplegend').innerHTML = legend(highlight(cols, greek), greek) +
    ` <span>${esc(textName(id))}${[...new Set(accs.flatMap(a => [...a.copy]))].map(t => ' · ' + esc(t)).join('')}</span>`;
  cols.addEventListener('click', e => wordTapIn(cols, e));
  cols.querySelectorAll('.cref').forEach(b => b.onclick = () => {
    const a = accs.find(x => x.g === +b.dataset.g); show('gpWide', false);
    if (navGo) navGo(GOSPELS[a.g], a.rs[0][0] - 1, a.rs[0][1]);
  });
}
// ---- Full screen (like the Gospel Parallels site): passage list, big title, columns side by side.
const wide = $('#gpWide');
const ABBR = ['Mt', 'Mk', 'Lk', 'Jn'];
function drawList(all) {
  const L = $('#gwList'); if (!wide.classList.contains('full')) return;
  let sect = '', h = '';
  all.forEach((x, i) => {
    if (x.s !== sect) { sect = x.s; h += `<div class="grp">${esc(sect)}</div>`; }
    h += `<button class="it${i === cur ? ' on' : ''}" data-i="${i}"><span>${esc(x.t)}</span><span class="dots">${x.r.map((r, g) => `<i class="g${g}${r.length ? '' : ' off'}">${ABBR[g][0]}</i>`).join('')}</span></button>`;
  });
  L.innerHTML = h;
  L.querySelectorAll('.it').forEach(b => b.onclick = () => { cur = +b.dataset.i; if (innerWidth <= 900) wide.classList.add('noside'); drawSynopsis(); });
  const on = L.querySelector('.it.on'); if (on) requestAnimationFrame(() => on.scrollIntoView({ block: 'nearest' }));
}
// Full screen = the browser's full screen only (hides the app's bars and the device's); the layout is the same.
const fsLabel = () => { $('#gwFull').textContent = document.fullscreenElement === wide ? '✕ Exit full screen' : '⛶ Full screen'; };
$('#gwFull').onclick = () => {
  try { document.fullscreenElement === wide ? document.exitFullscreen().catch(() => { }) : wide.requestFullscreen && wide.requestFullscreen().catch(() => { }); } catch (e) { }
};
document.addEventListener('fullscreenchange', fsLabel);
$('#gwSide').onclick = () => { wide.classList.toggle('noside'); const on = $('#gwList .it.on'); if (on) on.scrollIntoView({ block: 'center' }); };
const fs = () => +(localStorage.getItem('ib.gpfs') || 14.5);
const setFs = v => { v = Math.min(26, Math.max(11, v)); localStorage.setItem('ib.gpfs', v); $('#gpWideBody').style.setProperty('--gpfs', v + 'px'); };
$('#gwSmaller').onclick = () => setFs(fs() - 1.5);
$('#gwBigger').onclick = () => setFs(fs() + 1.5);
setFs(fs());
// Closing the window leaves the browser's full screen too.
new MutationObserver(() => { if (wide.hidden && document.fullscreenElement === wide) document.exitFullscreen().catch(() => { }); })
  .observe(wide, { attributes: true, attributeFilter: ['hidden'] });

// Find a passage by reference ("Mark 4:35", "Lk 7") or by title / words in the title.
function find(all, q) {
  q = q.trim(); if (!q) return;
  const r = parseRef(q);
  let i = -1;
  if (r && isGospel(r.b)) i = all.findIndex(p => p.r[r.b - MT].some(x => inRange(x, r.c + 1, r.v || x[1]) || (!r.v && x[0] <= r.c + 1 && r.c + 1 <= x[2])));
  if (i < 0) { const words = q.toLowerCase().replace(/"/g, '').split(/\s+/); i = all.findIndex(p => words.every(w => (p.t + ' ' + p.n).toLowerCase().includes(w))); }
  if (i < 0) { $('#gwFind').classList.add('miss'); setTimeout(() => $('#gwFind') && $('#gwFind').classList.remove('miss'), 800); return; }
  cur = i; drawSynopsis();
}
addEventListener('keydown', e => {
  if ($('#gpWide').hidden || e.target.matches('input, select, textarea')) return;
  if (e.key === 'ArrowLeft') $('#gwPrev').click();
  if (e.key === 'ArrowRight') $('#gwNext').click();
});
on('notebook', () => { if (!$('#gpWide').hidden && state.tr === 'auto') drawSynopsis(); });
