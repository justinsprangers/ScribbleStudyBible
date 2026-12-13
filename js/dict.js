// Study panel → People & places: Bible dictionary from the Theographic Bible Metadata (CC BY-SA 4.0) with
// Easton's Bible Dictionary (public domain) and OpenBible.info place coordinates. Data from build_dictionary.py:
//   texts/dict/index.json   [[key, label, kind (p person / l place / e term), verseCount]]
//   texts/dict/e/<x>.json   entries by key            texts/dict/v/<BOOK>.json   people/places named per verse
// The tab shows who and what is named in the focused verse, a search box for any name or word, and an entry view
// (family, years, map, Easton's article, every verse that names them). Maps use OpenStreetMap tiles (online only).
import { B, esc, refName } from './core.js';
import { loadBook } from './translations.js';
import { verseText } from './search.js';

const cache = new Map();
const getJSON = url => { if (!cache.has(url)) cache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { cache.delete(url); throw e; })); return cache.get(url); };
const entry = async k => (await getJSON(`texts/dict/e/${(k.slice(2).toLowerCase().replace(/[^a-z]/g, '')[0]) || '_'}.json`))[k];
const KIND = { p: 'person', l: 'place', e: 'dictionary' };
const CREDIT = `People and places: <a href="https://github.com/robertrouse/theographic-bible-metadata" target="_blank" rel="noopener">Theographic Bible Metadata</a> (CC BY-SA 4.0) · articles from Easton's Bible Dictionary (1897) · coordinates from OpenBible.info · map © OpenStreetMap contributors`;

const state = { key: null, stack: [], q: '', shown: 30 };
export const dictKey = () => state.key + '|' + state.q;
export function setDictEntry(k) { state.key = k; state.stack = []; state.q = ''; state.shown = 30; }

export async function renderDict(body, focus, links) {
  body.innerHTML = `<div class="dsearch"><input type="search" id="dictQ" placeholder="Look up a person, place or word (e.g. Bethel, Ruth, covenant)" value="${esc(state.q)}"></div>
    <div class="dverse"></div><div class="dmain"></div><p class="fine lcredit">${CREDIT}</p>`;
  const q = body.querySelector('#dictQ');
  let t; q.oninput = () => { clearTimeout(t); t = setTimeout(() => { state.q = q.value.trim(); state.key = null; state.stack = []; drawMain(body, links); }, 200); };
  await dictVerse(body, focus, links);
  await drawMain(body, links);
}

// Chips for the people and places named in the focused verse (redrawn as you read, without touching the rest).
export async function dictVerse(body, focus, links) {
  const el = body.querySelector('.dverse'); if (!el) return;
  let keys = [];
  try { keys = ((await loadBook('dict/v', focus.b))[focus.c] || {})[focus.v] || []; } catch (e) { }
  const idx = await index();
  const name = new Map(idx.map(r => [r[0], r]));
  el.innerHTML = `<p class="fine">${keys.length ? `Named in ${esc(refName(focus.b, focus.c))}:${focus.v}:` : `No people or places named in ${esc(refName(focus.b, focus.c))}:${focus.v}.`}</p>` +
    (keys.length ? `<div class="dchips">${keys.filter(k => name.has(k) && k !== 'p:god_1324').map(k => `<button class="dchip k${k[0]}" data-k="${esc(k)}">${esc(name.get(k)[1])}</button>`).join('')}</div>` : '');
  el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => openEntry(body, b.dataset.k, links, true));
}
const index = () => getJSON('texts/dict/index.json');

async function drawMain(body, links) {
  const main = body.querySelector('.dmain'); if (!main) return;
  if (state.key) return drawEntry(body, main, links);
  if (!state.q) { main.innerHTML = ''; return; }
  const ql = state.q.toLowerCase(), idx = await index();
  const starts = idx.filter(r => r[1].toLowerCase().startsWith(ql)), has = idx.filter(r => !r[1].toLowerCase().startsWith(ql) && r[1].toLowerCase().includes(ql));
  const res = [...starts, ...has].sort((a, b) => (b[1].toLowerCase().startsWith(ql) - a[1].toLowerCase().startsWith(ql)) || ('ple'.indexOf(a[2]) - 'ple'.indexOf(b[2])) || (b[3] - a[3])).slice(0, 60);
  main.innerHTML = res.length ? res.map(r => `<button class="hit" data-k="${esc(r[0])}"><b>${esc(r[1])}</b> <span class="fine">${KIND[r[2]]}${r[3] ? ` · ${r[3]} verse${r[3] === 1 ? '' : 's'}` : ''}</span></button>`).join('')
    : `<p class="fine">Nothing found for "${esc(state.q)}".</p>`;
  main.querySelectorAll('[data-k]').forEach(b => b.onclick = () => openEntry(body, b.dataset.k, links, true));
}

function openEntry(body, k, links, push) {
  if (push && state.key) state.stack.push(state.key);
  state.key = k; state.shown = 30;
  drawMain(body, links);
  body.querySelector('.dmain').scrollIntoView({ block: 'start' });
}

const yr = y => { const n = parseInt(y, 10); return isNaN(n) ? '' : n < 0 ? `${-n} BC` : `AD ${n}`; };
async function drawEntry(body, main, links) {
  const k = state.key;
  main.innerHTML = '<p class="fine">Loading…</p>';
  let e; try { e = await entry(k); } catch (err) { main.innerHTML = '<p class="fine">Couldn\'t load the dictionary (it downloads the first time; needs a connection).</p>'; return; }
  if (state.key !== k) return;
  if (!e) { main.innerHTML = '<p class="fine">Not found.</p>'; return; }
  const kind = k[0], rel = e.rel || {};
  const relRow = (label, list) => list && list.length ? `<p class="wline"><b>${label}:</b> ${list.map(([rk, n]) => `<a class="dlink" data-k="${esc(rk)}">${esc(n)}</a>`).join(', ')}</p>` : '';
  const years = e.y && (e.y[0] || e.y[1]) ? `<p class="wline"><b>Dates (approximate, from the Theographic timeline):</b> ${[yr(e.y[0]) && 'born ' + yr(e.y[0]), yr(e.y[1]) && 'died ' + yr(e.y[1])].filter(Boolean).join(', ')}</p>` : '';
  const vs = e.vs ? e.vs.split(',').map(r => r.split('.').map(Number)) : [];
  main.innerHTML = `<div class="thead">${state.stack.length || state.q ? '<button class="back dback">‹ Back</button>' : ''}<b class="dname">${esc(e.n)}</b> <span class="fine">${KIND[kind]}${e.ty ? ' · ' + esc(e.ty) : ''}${e.g ? ' · ' + esc(e.g.toLowerCase()) : ''}</span></div>
    ${e.aka ? `<p class="wline"><b>Also called:</b> ${esc(e.aka)}</p>` : ''}${years}
    ${relRow('Father', rel.father)}${relRow('Mother', rel.mother)}${relRow('Spouse', rel.partners)}${relRow('Children', rel.children)}${relRow('Siblings', rel.siblings)}
    ${e.lat != null ? mapHtml(e) : ''}${e.note ? `<p class="fine">${esc(e.note)}</p>` : ''}
    ${e.d ? `<div class="lbody dbody">${e.d}</div>` : '<p class="fine">No dictionary article.</p>'}
    ${vs.length ? `<h4>Named in ${vs.length} verse${vs.length === 1 ? '' : 's'}</h4><div class="dvs"></div>` : ''}`;
  const back = main.querySelector('.dback');
  if (back) back.onclick = () => { state.key = state.stack.pop() || null; drawMain(body, links); };
  main.querySelectorAll('.dlink').forEach(a => a.onclick = () => openEntry(body, a.dataset.k, links, true));
  main.querySelectorAll('.lref').forEach(a => a.onclick = () => { const [b, c, v] = a.dataset.r.split('.').map(Number); if (B[b] && c >= 1 && c <= B[b].ch.length) links.go(b, c - 1, v); });
  const box = main.querySelector('.dvs');
  const draw = () => {
    box.innerHTML = vs.slice(0, state.shown).map(([b, c, v], i) => `<button class="xr" data-i="${i}"><b>${B[b].name} ${c}:${v}</b>${esc(verseText(b, c, v) || '')}</button>`).join('') +
      (vs.length > state.shown ? `<button class="add dmore">Show more (${vs.length - state.shown} left)</button>` : '');
    box.querySelectorAll('.xr').forEach(x => x.onclick = () => { const [b, c, v] = vs[+x.dataset.i]; links.go(b, c - 1, v); });
    const m = box.querySelector('.dmore'); if (m) m.onclick = () => { state.shown += 100; draw(); };
  };
  if (box) draw();
}

// A small map: 3×2 OpenStreetMap tiles at zoom 7 around the place, with a pin. Online only (no tiles cached).
function mapHtml(e) {
  const z = 7, n = 2 ** z, x = (e.lon + 180) / 360 * n, lr = e.lat * Math.PI / 180, y = (1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n;
  const tx = Math.floor(x) - 1, ty = Math.floor(y) - (y % 1 < 0.5 ? 1 : 0);
  let tiles = '';
  for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) tiles += `<img src="https://tile.openstreetmap.org/${z}/${tx + i}/${ty + j}.png" style="left:${i * 256}px;top:${j * 256}px" alt="" loading="lazy">`;
  const px = (x - tx) * 256, py = (y - ty) * 256;
  return `<div class="dmap" title="${esc(e.n)}"><div class="dtiles" style="--px:${px}px;--py:${py}px">${tiles}<span class="dpin" style="left:${px}px;top:${py}px"></span></div></div>
    <p class="fine"><a href="https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lon}#map=10/${e.lat}/${e.lon}" target="_blank" rel="noopener">Open in a full map</a> · ${e.lat}, ${e.lon} (traditional or proposed location)</p>`;
}
