// Search: references ("Jn 3:16"), and three result tabs: Words (exact words), Topics (Nave's), Meaning (on-device AI).
import { $, B, NT_START, st, esc, show, toast, on, emit, offX, ask } from './core.js';
import { open, pageFor, scroller } from './viewer.js';
import { loadBook } from './translations.js';
import { allRecords } from './store.js';
import { tagName } from './tags.js';
import { hwEnabled, hwTurnOn, hwRun, hwSearch, hwState } from './handwriting.js';

const ALIAS = { jn: 'JHN', jhn: 'JHN', mt: 'MAT', mk: 'MRK', mr: 'MRK', lk: 'LUK', ps: 'PSA', pss: 'PSA', psalm: 'PSA',
  psalms: 'PSA', psa: 'PSA', songofsongs: 'SNG', songofsolomon: 'SNG',
  pr: 'PRO', prv: 'PRO', jg: 'JDG', jdg: 'JDG', ezk: 'EZK', jl: 'JOL', nm: 'NUM', dt: 'DEU', sos: 'SNG', song: 'SNG',
  php: 'PHP', phil: 'PHP', phm: 'PHM', philem: 'PHM', jas: 'JAS', jm: 'JAS', jud: 'JUD', jude: 'JUD', rv: 'REV', re: 'REV',
  ac: 'ACT', ro: 'ROM', rm: 'ROM', ga: 'GAL', ep: 'EPH', col: 'COL', ti: 'TIT', hb: 'HEB', ec: 'ECC', qoh: 'ECC',
  ex: 'EXO', gn: 'GEN', lv: 'LEV', jsh: 'JOS', ru: 'RUT', ne: 'NEH', es: 'EST', jb: 'JOB', is: 'ISA', je: 'JER',
  la: 'LAM', dn: 'DAN', ho: 'HOS', am: 'AMO', ob: 'OBA', jon: 'JON', mi: 'MIC', na: 'NAM', zp: 'ZEP',
  hg: 'HAG', zc: 'ZEC', ml: 'MAL' };
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export function findBook(name) {
  const n = norm(name);
  if (!n) return -1;
  for (const [i, b] of B.entries()) if (norm(b.name) === n || b.code.toLowerCase() === n) return i;
  if (ALIAS[n]) return B.findIndex(b => b.code === ALIAS[n]);
  return B.findIndex(b => norm(b.name).startsWith(n) && n.length >= 2);
}
export function parseRef(q) {
  const m = q.trim().match(/^((?:[1-3]\s*)?[a-z][a-z .]*?)\s*(\d+)?(?:\s*[:.]\s*(\d+))?$/i);
  if (!m) return null;
  const b = findBook(m[1]);
  if (b < 0) return null;
  const c = m[2] ? +m[2] - 1 : 0;
  if (c < 0 || c >= B[b].ch.length) return null;
  if (!m[2] && B[b].ch.length > 1 && m[1].trim().split(/\s+/).length > 1) return null;  // "love one" isn't a book
  return { b, c, v: m[3] ? +m[3] : null };
}

let INDEX = null;                        // [{b, c, v, t (plain), l (lowercase)}]
function buildIndex() {
  INDEX = [];
  const tmp = document.createElement('div');
  B.forEach((bk, b) => bk.ch.forEach((blocks, c) => {
    let cur = null;
    for (const [k, h] of blocks) {
      if (k === 'h') continue;
      for (const part of h.split(/(?=<sup data-v=)/)) {
        const m = part.match(/^<sup data-v="(\d+)">\d+<\/sup>/);
        tmp.innerHTML = m ? part.slice(m[0].length) : part;
        const t = tmp.textContent;
        if (m) { cur = { b, c, v: +m[1], t }; INDEX.push(cur); }
        else if (cur) cur.t += ' ' + t;
      }
    }
  }));
  for (const r of INDEX) { r.t = r.t.replace(/\s+/g, ' ').trim(); r.l = fold(r.t); }
}
const fold = s => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Search has three tabs: Words (exact words), Topics (Nave's Topical Bible), Meaning (AI, by meaning).
let lastQ = '', rtab = ['words', 'topics', 'meaning', 'hw', 'mine'].includes(localStorage.getItem('ib.rtab')) ? localStorage.getItem('ib.rtab') : 'words';
// Scope: a range of books [first, last] (indexes into B). Named ranges, "This book", or your own (ib.scopeCustom).
const bi = code => B.findIndex(b => b.code === code);
const RANGES = { law: ['GEN', 'DEU'], hist: ['JOS', 'EST'], wis: ['JOB', 'SNG'], proph: ['ISA', 'MAL'], gosp: ['MAT', 'JHN'],
  ga: ['MAT', 'ACT'], paul: ['ROM', 'PHM'], gen: ['HEB', 'REV'] };
function scopeRange() {
  const sc = $('#scope').value;
  if (sc === 'ot') return [0, NT_START - 1];
  if (sc === 'nt') return [NT_START, B.length - 1];
  if (sc === 'book') return [st.b, st.b];
  if (RANGES[sc]) return RANGES[sc].map(bi);
  if (sc === 'custom') { const r = (localStorage.getItem('ib.scopeCustom') || '').split(',').map(Number); if (r.length === 2 && r.every(n => n >= 0)) return r; }
  return [0, B.length - 1];
}
const inScope = b => { const [lo, hi] = scopeRange(); return b >= lo && b <= hi; };
// "Romans-Galatians", "Rom to Gal", "Isaiah" -> [lo, hi] or null
export function parseRange(s) {
  const parts = String(s || '').split(/\s*[-–—]\s*|\s+to\s+/i).filter(Boolean);
  if (!parts.length || parts.length > 2) return null;
  const ix = parts.map(p => findBook(p.trim()));
  if (ix.some(i => i < 0)) return null;
  return [Math.min(...ix), Math.max(...ix)];
}
function customLabel() {
  const r = (localStorage.getItem('ib.scopeCustom') || '').split(',').map(Number);
  const o = $('#scope option[value="custom"]');
  o.textContent = r.length === 2 && r.every(n => n >= 0) ? (r[0] === r[1] ? B[r[0]].name : `${B[r[0]].name}–${B[r[1]].name}`) + ' (change…)' : 'Choose books…';
}
{ const s = localStorage.getItem('ib.scope'); if (s && $(`#scope option[value="${s}"]`)) $('#scope').value = s; customLabel(); }
const hitHtml = (r, i, body) => `<button class="hit" data-i="${i}"><b>${B[r.b].name} ${r.c + 1}:${r.v}</b>${body}</button>`;
function bindHits(list) {
  $('#rlist').querySelectorAll('.hit').forEach(el => el.onclick = () => {
    const r = list[+el.dataset.i];
    if (innerWidth < 900) show('results', false);
    open(r.b, r.c, r.v);
  });
}

// Other translations stored with the app (texts/<id>/<BOOK>.json: chapters of verse strings).
const TR_INDEX = new Map();
function trIndex(id) {
  if (id === 'bsb') { if (!INDEX) buildIndex(); return INDEX; }
  if (!TR_INDEX.has(id)) TR_INDEX.set(id, Promise.all(B.map((_, b) => loadBook(id, b))).then(books => {
    const out = [], tmp = document.createElement('div');
    books.forEach((chs, b) => chs.forEach((vs, c) => vs.forEach((t, i) => {
      if (!t) return;
      if (t.includes('<')) { tmp.innerHTML = t; t = tmp.textContent; }
      t = t.replace(/\s+/g, ' ').trim(); out.push({ b, c, v: i + 1, t, l: fold(t) });
    })));
    TR_INDEX.set(id, out); return out;
  }).catch(e => { TR_INDEX.delete(id); throw e; }));
  return TR_INDEX.get(id);
}
const searchTr = () => localStorage.getItem('ib.str') || 'bsb';
function contextText(r, d) {
  const id = searchTr();
  if (id === 'bsb') return verseText(r.b, r.c + 1, r.v + d);
  const idx = TR_INDEX.get(id);
  if (!Array.isArray(idx)) return null;
  idx.byKey ||= new Map(idx.map(x => [`${x.b}.${x.c}.${x.v}`, x.t]));
  return idx.byKey.get(`${r.b}.${r.c}.${r.v + d}`);
}

function wordSearch(q, index) {
  const terms = [];
  fold(q).replace(/"([^"]+)"|(\S+)/g, (_, ph, w) => terms.push((ph || w).trim()));
  if (!terms.length) return { res: [], close: [], hl: null };
  const tests = terms.map(t => new RegExp((/^\w/.test(t) ? '\\b' : '') + reEsc(t).replace(/\\\*$/, '\\w*'), 'i'));
  const res = index.filter(r => inScope(r.b) && tests.every(re => re.test(r.l)));
  const c = closeMatches(q, index, new Set(res));
  const hl = new RegExp('(' + [...terms.map(t => (/^\w/.test(t) ? '\\b' : '') + reEsc(t.replace(/\*$/, ''))), ...c.stems.map(s => '\\b' + reEsc(s) + '\\w*')].join('|') + ')', 'gi');
  return { res, close: c.list, hl };
}

// ---- Close matches: translations word things differently ("raise you up on the last day" vs the BSB's "raise him
// up at the last day"), so besides verses with every word, list verses with most of the words that matter.
// Pronouns and small words are ignored, word endings are loosened (raise/raised/raising, day/days), and rarer words
// count more (a verse matching "raise" + "last day" beats one that only says "day"). Words in your order score extra.
const CLOSE_HEAD = `<h4 class="minesec">Close matches <span class="fine">most of the important words, best first</span></h4>`;
const MINOR = new Set(('i you he she it we they me him her us them my your his its our their mine yours thee thou thy thine ye ' +
  'on at in of the a an to and or but for with by from into onto upon unto will shall would should be is are was were been am ' +
  'that this these those which who whom what so as not no all up out down').split(' '));
const stem = w => { w = w.replace(/'s$/, ''); for (const s of ['eth', 'est', 'ing', 'ed', 'es', 's']) if (w.length - s.length >= 3 && w.endsWith(s)) { w = w.slice(0, -s.length); break; } return w.length > 4 && w.endsWith('e') ? w.slice(0, -1) : w; };
function closeMatches(q, index, exact) {
  const words = fold(q).replace(/["*]/g, ' ').split(/[^a-z']+/).filter(Boolean);
  const key = words.filter(w => !MINOR.has(w));
  if (key.length < 2) return { list: [], stems: [] };
  const stems = [...new Set(key.map(stem))], res = stems.map(s => new RegExp('\\b' + s.replace(/[^a-z']/g, '') + '\\w*', 'i'));
  const pool = index.filter(r => inScope(r.b));
  const df = res.map(re => pool.filter(r => re.test(r.l)).length);
  const wt = df.map(n => Math.log((pool.length + 1) / (n + 1)) + 0.5), total = wt.reduce((a, b) => a + b, 0);
  const need = Math.max(2, Math.ceil(stems.length * 0.6)), out = [];
  for (const r of pool) {
    if (exact.has(r)) continue;
    let w = 0, n = 0, last = -1, inOrder = 0;
    for (let i = 0; i < res.length; i++) { const m = res[i].exec(r.l); if (m) { w += wt[i]; n++; if (m.index > last) inOrder++; last = m.index; } }
    if (n < need || w / total < 0.6) continue;
    out.push({ ...r, score: w / total + 0.15 * (inOrder / stems.length) + 0.05 * (n === stems.length) });
  }
  out.sort((a, b) => b.score - a.score || a.b - b.b || a.c - b.c || a.v - b.v);
  return { list: out.slice(0, exact.size >= 20 ? 40 : 300), stems };   // plenty of exact hits: only the best few close ones
}
// Results: a bar per book with hits (tap one to see just that book), then the verses, 200 at a time.
let bookPick = null, shownN = 200;
function renderWords(w) {
  if (!w) { $('#rlist').innerHTML = '<p class="fine">Loading that translation…</p>'; return; }
  const both = [...w.res, ...w.close];
  const per = new Map(); for (const r of both) per.set(r.b, (per.get(r.b) || 0) + 1);
  if (bookPick != null && !per.has(bookPick)) bookPick = null;
  const res = bookPick == null ? both : both.filter(r => r.b === bookPick), firstClose = res.findIndex(r => r.score != null);
  const peak = Math.max(1, ...per.values()), tr = searchTr().toUpperCase();
  let h = both.length ? `<p class="fine scount">${w.res.length} verse${w.res.length === 1 ? '' : 's'} with every word${w.close.length ? `, ${w.close.length} close match${w.close.length === 1 ? '' : 'es'}` : ''} · ${per.size} book${per.size === 1 ? '' : 's'} (${tr})${bookPick != null ? ` · showing ${B[bookPick].name} <button class="mini" id="bookAll">Show all</button>` : ''}</p>` : '';
  if (per.size > 1) h += `<div class="bookbars">${[...per].map(([b, n]) => `<button data-bk="${b}" class="${b === bookPick ? 'on' : ''}" title="${B[b].name}: ${n}"><span>${n}</span><i style="height:${Math.max(4, Math.round(100 * n / peak))}%"></i><small>${B[b].code[0] + B[b].code.slice(1).toLowerCase()}</small></button>`).join('')}</div>`;
  const shown = res.slice(0, shownN);
  h += shown.map((r, i) => (i === firstClose ? `<h4 class="minesec">Close matches <span class="fine">most of the words, best first (wording differs between translations)</span></h4>` : '') + `<div class="hitw">${hitHtml(r, i, esc(r.t).replace(w.hl, '<mark>$1</mark>'))}<button class="ctx cap" data-i="${i}" title="Verses around it">⋯<span>Context</span></button><div class="ctxv" hidden></div></div>`).join('');
  if (res.length > shownN) h += `<button id="moreHits" class="morehits">Show ${Math.min(200, res.length - shownN)} more (${res.length - shownN} left)</button>`;
  if (!both.length) h += '<p class="fine">No verses contain all or most of those words. Try the Topics or Meaning tab, another translation, or a wider range of books.</p>';
  $('#rlist').innerHTML = h;
  bindHits(shown);
  $('#rlist').querySelectorAll('[data-bk]').forEach(el => el.onclick = () => { const b = +el.dataset.bk; bookPick = bookPick === b ? null : b; shownN = 200; renderWords(w); });
  const all = $('#bookAll'); if (all) all.onclick = () => { bookPick = null; renderWords(w); };
  const more = $('#moreHits'); if (more) more.onclick = () => { const y = $('#rlist').scrollTop; shownN += 200; renderWords(w); $('#rlist').scrollTop = y; };
  $('#rlist').querySelectorAll('.ctx').forEach(el => el.onclick = () => {
    const r = shown[+el.dataset.i], box = el.nextElementSibling;
    if (box.hidden) box.innerHTML = [-2, -1, 0, 1, 2].map(d => { const t = d ? contextText(r, d) : r.t; return t ? `<p${d ? '' : ' class="cur"'}><sup>${r.v + d}</sup> ${esc(t)}</p>` : ''; }).join('');
    box.hidden = !box.hidden;
  });
}

// ---- Topics (Nave's)
const TOPIC_BY_NAME = new Map((window.TOPICS || []).map(t => [t[0], t]));
const small = new Set(['of', 'the', 'and', 'in', 'to', 'a', 'an', 'for', 'on', 'by', 'with', 'or', 'as', 'at']);
const tcase = s => s.toLowerCase().replace(/[a-z][a-z']*/g, (w, i) => i && small.has(w) ? w : w[0].toUpperCase() + w.slice(1));
export function topicSearch(q) {
  const qq = fold(q).replace(/["*]/g, '').trim(), words = qq.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const stem = w => w.replace(/(ies|es|s|ing|ed|ness)$/, '');
  const res = [];
  for (const t of window.TOPICS || []) {
    const n = t[0].toLowerCase();
    let score = 0;
    if (n === qq) score = 100;
    else if (n.startsWith(qq)) score = 70;
    else if (words.every(w => n.includes(stem(w)))) score = 50;
    else {
      const hits = t[1].filter(l => words.every(w => l[1].toLowerCase().includes(stem(w)))).length;
      if (hits) score = 10 + Math.min(hits, 20);
    }
    if (score) res.push({ t, score: score - n.length / 100 });
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 80).map(r => r.t);
}
const refCount = t => t[1].reduce((n, l) => n + (l[2] ? l[2].split(' ').length : 0), 0);
function renderTopicList(list) {
  $('#rlist').innerHTML = list.length
    ? list.map((t, i) => `<button class="hit topic" data-t="${i}"><b>${esc(tcase(t[0]))}</b><span class="fine">${t[1].length} heading${t[1].length === 1 ? '' : 's'} · ${refCount(t)} references</span></button>`).join('')
    : '<p class="fine">No Nave\'s topics match. Try another word (e.g. "anger" rather than "angry"), or the Meaning tab.</p>';
  $('#rlist').querySelectorAll('[data-t]').forEach(el => el.onclick = () => openTopic(list[+el.dataset.t], () => renderTopicList(list)));
}
export function parseNaveRef(s) {
  const m = s.match(/^(\d+)\.(\d+)\.(\d+)(?:-(\d+)(?:\.(\d+))?)?$/);
  if (!m) return null;
  const r = { b: +m[1], c: +m[2], v1: +m[3], v2: m[4] ? +(m[5] ? m[5] : m[4]) : 0, c2: m[5] ? +m[4] : 0 };
  if (!B[r.b] || !B[r.b].ch[r.c - 1]) return null;
  return r;
}
function refLabel(r) {
  const n = B[r.b].name;
  if (!r.v1) return `${n} ${r.c}`;
  if (r.c2) return `${n} ${r.c}:${r.v1}–${r.c2}:${r.v2}`;
  return `${n} ${r.c}:${r.v1}${r.v2 ? '–' + r.v2 : ''}`;
}
let VERSE = null;
export function verseText(b, c, v) {
  if (!INDEX) buildIndex();
  if (!VERSE) { VERSE = new Map(); for (const r of INDEX) VERSE.set(`${r.b}.${r.c + 1}.${r.v}`, r.t); }
  return VERSE.get(`${b}.${c}.${v}`);
}
function refText(r) {
  if (!r.v1) return (verseText(r.b, r.c, 1) || '') + ' …';
  const last = r.c2 ? 999 : (r.v2 || r.v1), out = [];
  for (let v = r.v1; v <= Math.min(last, r.v1 + 5); v++) { const t = verseText(r.b, r.c, v); if (t) out.push(`<sup>${v}</sup>${esc(t)}`); else break; }
  return out.join(' ') + (last > r.v1 + 5 ? ' …' : '');
}
function openTopic(t, back) {
  const refsOf = l => l[2] ? l[2].split(' ').map(parseNaveRef).filter(Boolean) : [];
  const body = t[1].map((l, i) => {
    const refs = refsOf(l);
    const label = l[3]
      ? `<a href="#" class="see" data-see="${esc(l[3])}">See ${esc(tcase(l[3]))}</a>`
      : `<span class="tl">${esc(/[a-z]/.test(l[1] || '') ? l[1] : tcase(l[1] || ''))}</span>`;
    return `<div class="tline d${l[0]}">${label}${refs.length ? ` <button class="show" data-l="${i}">show verses</button>` : ''}
      <div class="chips">${refs.map((r, j) => `<a href="#" class="chip" data-l="${i}" data-r="${j}">${refLabel(r)}</a>`).join('')}</div>
      <div class="vtext" data-l="${i}" hidden></div></div>`;
  }).join('');
  $('#rlist').innerHTML = `<div class="thead"><button class="back">‹ Back</button><b>${esc(tcase(t[0]))}</b></div>${body}
    <p class="fine">From Nave's Topical Bible (public domain), via BibleData by Brady Stephenson (CC BY 4.0). Nave's verse numbers follow the KJV and may differ by a verse in a few places.</p>`;
  $('#rlist').scrollTop = 0;
  $('#rlist .back').onclick = back;
  $('#rlist').querySelectorAll('.chip').forEach(a => a.onclick = e => {
    e.preventDefault();
    const r = refsOf(t[1][+a.dataset.l])[+a.dataset.r];
    if (innerWidth < 900) show('results', false);
    open(r.b, r.c - 1, r.v1 || null);
  });
  $('#rlist').querySelectorAll('.show').forEach(btn => btn.onclick = () => {
    const box = $(`#rlist .vtext[data-l="${btn.dataset.l}"]`);
    if (box.hidden) box.innerHTML = refsOf(t[1][+btn.dataset.l]).map(r => `<p><b>${refLabel(r)}</b> ${refText(r)}</p>`).join('');
    box.hidden = !box.hidden;
    btn.textContent = box.hidden ? 'show verses' : 'hide verses';
  });
  $('#rlist').querySelectorAll('.see').forEach(a => a.onclick = e => {
    e.preventDefault();
    const target = TOPIC_BY_NAME.get(a.dataset.see) || TOPIC_BY_NAME.get(a.dataset.see.split(',')[0].trim());
    if (target) openTopic(target, () => openTopic(t, back)); else toast('That topic isn\'t in this copy of Nave\'s');
  });
}

// ---- Meaning (semantic search, runs on the device)
// The verse vectors (semantic.bin) were made by build_semantic.py with the same model the browser runs here.
const TFJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const SEM = { meta: null, vecs: null, embed: null, loading: null };
export function loadSemantic(progress) {
  return SEM.loading ||= (async () => {
    progress('Loading verse data…');
    const [meta, buf] = await Promise.all([fetch('semantic.json').then(r => r.json()), fetch('semantic.bin').then(r => r.arrayBuffer())]);
    SEM.meta = meta; SEM.vecs = new Int8Array(buf);
    progress('Loading the AI model (first time only, about 35 MB)…');
    const T = await import(TFJS);
    T.env.allowLocalModels = false;
    const extractor = await T.pipeline('feature-extraction', meta.model, {
      dtype: 'q8',
      progress_callback: p => { if (p.status === 'progress' && p.file && p.file.endsWith('.onnx')) progress(`Loading the AI model… ${Math.round(p.progress)}%`); },
    });
    SEM.embed = async text => (await extractor(text, { pooling: meta.pooling, normalize: true })).data;
    localStorage.setItem('ib.semantic', '1');
  })().catch(err => { SEM.loading = null; throw err; });
}
export async function meaningSearch(q, opts = {}) {   // opts: {all: ignore the scope menu, limit}
  const qv = await SEM.embed(SEM.meta.query_prefix + q);
  const { dim, count, refs } = SEM.meta, V = SEM.vecs, scores = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let s = 0;
    for (let j = 0, o = i * dim; j < dim; j++) s += V[o + j] * qv[j];
    scores[i] = s;
  }
  const order = Array.from(scores.keys()).filter(i => opts.all || inScope(refs[i][0])).sort((a, b) => scores[b] - scores[a]);
  const res = [], taken = new Set();
  for (const i of order) {                    // skip near-duplicates (neighboring verses of a hit)
    const [b, c, v] = refs[i];
    if ([-2, -1, 0, 1, 2].some(d => taken.has(`${b}.${c}.${v + d}`))) continue;
    taken.add(`${b}.${c}.${v}`);
    res.push({ b, c, v, s: scores[i] * SEM.meta.scale / 127 });
    if (res.length >= (opts.limit || 60)) break;
  }
  return res;
}
async function renderMeaning(q) {
  const list = $('#rlist');
  if (!SEM.embed) {
    if (!localStorage.getItem('ib.semantic')) {
      list.innerHTML = `<div class="sem-off"><p><b>Meaning search</b> finds verses about an idea even when they don't use your words (try <i>God's care when I'm worried</i>).</p>
        <p class="fine">It runs a small AI model on this device. The first time, it downloads about 50 MB (the model plus verse data); after that it works offline. Nothing you type is sent anywhere.</p>
        <button id="semOn">Turn on meaning search</button></div>`;
      $('#semOn').onclick = () => { localStorage.setItem('ib.semantic', '1'); renderMeaning(q); };
      return;
    }
    try { await loadSemantic(msg => list.innerHTML = `<p class="fine">${msg}</p>`); }
    catch (err) { list.innerHTML = `<p class="fine">Couldn't load meaning search (${esc(err.message || String(err))}). The first load needs an internet connection.</p>`; return; }
  }
  if (q !== lastQ || rtab !== 'meaning') return;
  list.innerHTML = '<p class="fine">Searching…</p>';
  if (!INDEX) buildIndex();
  const res = await meaningSearch(q);
  if (q !== lastQ || rtab !== 'meaning') return;
  // Lift verses that also share your important words (same loose matching as close matches), so a verse that is
  // close in meaning AND wording comes first. Meaning alone still decides the rest.
  const key = [...new Set(fold(q).split(/[^a-z']+/).filter(w => w && !MINOR.has(w)).map(stem))], kre = key.map(s => new RegExp('\\b' + s + '\\w*', 'i'));
  if (kre.length) { for (const r of res) { const t = fold(verseText(r.b, r.c + 1, r.v) || ''); r.s += 0.08 * kre.filter(re => re.test(t)).length / kre.length; } res.sort((a, b) => b.s - a.s); }
  const top = res.length ? res[0].s : 1;
  list.innerHTML = `<p class="fine">Closest in meaning first. These are suggestions; read them in context.</p>` +
    res.map((r, i) => hitHtml({ b: r.b, c: r.c, v: r.v }, i,
      `<span class="bar" style="width:${Math.max(8, Math.round(100 * r.s / top))}%"></span>${esc(verseText(r.b, r.c + 1, r.v) || '')}`)).join('');
  bindHits(res);
}

function setTab(t) {
  rtab = t; localStorage.setItem('ib.rtab', t);
  document.querySelectorAll('#rtabs [data-rt]').forEach(b => b.classList.toggle('on', b.dataset.rt === t));
  $('#rlist').scrollTop = 0;
  if (t === 'words') renderWords(search.words);
  else if (t === 'topics') renderTopicList(search.topics);
  else if (t === 'hw') renderHw(lastQ);
  else if (t === 'mine') renderMine(lastQ);
  else renderMeaning(lastQ);
}
function search(q) {
  lastQ = q; bookPick = null; shownN = 200; remember(q);
  if (isOrig(q)) return origSearch(q);
  const idx = trIndex(searchTr());
  if (idx instanceof Promise) {          // first search in KJV etc.: load it, then search again
    search.words = null; show('results'); $('#rt-words').textContent = 'Words …';
    if (rtab === 'words') renderWords(null);
    idx.then(() => { if (q === lastQ) search(q); }, () => { toast('Couldn\'t load that translation'); $('#str').value = 'bsb'; localStorage.setItem('ib.str', 'bsb'); search(q); });
    return;
  }
  search.words = wordSearch(q, idx);
  search.topics = topicSearch(q);
  $('#rt-words').textContent = `Words ${search.words.res.length}${search.words.close.length ? '+' + search.words.close.length : ''}`;
  $('#rt-topics').textContent = `Topics ${search.topics.length}`;
  show('results');
  // Stay on the last-used tab unless it found nothing.
  let t = rtab;
  const anyWords = search.words.res.length + search.words.close.length;
  if (t === 'words' && !anyWords) t = search.topics.length ? 'topics' : 'meaning';
  if (t === 'topics' && !search.topics.length) t = anyWords ? 'words' : 'meaning';
  updHwCount(q); updMineCount(q);
  setTab(t);
  if (t !== rtab) rtab = t;
}
document.querySelectorAll('#rtabs [data-rt]').forEach(b => b.onclick = () => lastQ && setTab(b.dataset.rt));
$('#searchForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (!q) return;
  const ref = parseRef(q);
  if (ref) { show('results', false); open(ref.b, ref.c, ref.v); $('#q').blur(); return; }
  search(q); $('#q').blur();
};
// Opening search again brings the last search back as you left it (tab, opened topic, scroll place), as long as
// the box still holds it. A hidden list loses its scroll place, so it's kept here.
let listTop = 0, reopened = false;
$('#results').addEventListener('click', () => listTop = $('#rlist').scrollTop, true);   // a tap (a verse, or ✕) is what closes it
function reopenResults() {
  if (!lastQ || !$('#results').hidden || $('#q').value.trim() !== lastQ) return false;
  const top = listTop;
  show('results'); $('#rlist').scrollTop = top;
  return true;
}
on('searchopen', reopenResults);                               // the Search button (ui.js)
$('#q').addEventListener('focus', () => { reopened = reopenResults(); });
$('#q').addEventListener('click', () => { if (reopened) { reopened = false; $('#q').select(); } });   // typing starts a new search
let lastScope = $('#scope').value;
$('#scope').onchange = async () => {
  if ($('#scope').value === 'custom') {
    const r = (localStorage.getItem('ib.scopeCustom') || '').split(',').map(Number);
    const cur = r.length === 2 && r.every(n => n >= 0) ? (r[0] === r[1] ? B[r[0]].name : `${B[r[0]].name}-${B[r[1]].name}`) : '';
    const v = await ask('Which books? One book or a range, e.g. "Romans-Galatians" or "Isaiah".', { input: cur, ok: 'Search these' });
    const rg = v == null ? null : parseRange(v);
    if (!rg) { if (v != null) toast('Couldn\'t read that. Try e.g. "Romans-Galatians"'); $('#scope').value = lastScope; return; }
    localStorage.setItem('ib.scopeCustom', rg.join(',')); customLabel();
  }
  lastScope = $('#scope').value; localStorage.setItem('ib.scope', lastScope);
  if (lastQ) search(lastQ);
};
$('#str').value = searchTr();
$('#str').onchange = () => { localStorage.setItem('ib.str', $('#str').value); if (lastQ) { rtab = 'words'; search(lastQ); } };

// ---- Recent searches (the search box offers them; native datalist)
function remember(q) {
  const h = [q, ...JSON.parse(localStorage.getItem('ib.qHist') || '[]').filter(x => x !== q)].slice(0, 15);
  localStorage.setItem('ib.qHist', JSON.stringify(h)); fillHist();
}
function fillHist() { $('#qHist').innerHTML = JSON.parse(localStorage.getItem('ib.qHist') || '[]').map(x => `<option value="${esc(x)}">`).join(''); }
fillHist();

// ---- Right-click (mouse) or long-press (finger, when the finger scrolls) a word on the page to search for it
scroller.addEventListener('contextmenu', e => {
  if (!(e.pointerType === 'mouse' || (e.pointerType === 'touch' && !document.body.classList.contains('fingerink'))) || !e.target.closest('.text')) return;
  const r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY), n = r && r.startContainer;
  if (!n || n.nodeType !== 3) return;
  const s = n.textContent, i = r.startOffset;
  let a = i, z = i; while (a > 0 && /[\p{L}'’-]/u.test(s[a - 1])) a--; while (z < s.length && /[\p{L}'’-]/u.test(s[z])) z++;
  const w = s.slice(a, z).replace(/^['’-]+|['’-]+$/g, '');
  if (w.length < 2) return;
  $('#q').value = w; rtab = 'words'; search(w);
});

// ---- Mine: your sticky notes, text boxes, sermons and tags, plus People & places names
async function mineSearch(q) {
  const terms = fold(q).split(/\s+/).filter(Boolean), has = s => { const l = fold(String(s || '')); return terms.every(t => l.includes(t)); };
  // Notes and sermons: every word, or a close match (most of the important words, loose endings; see closeMatches).
  const key = [...new Set(terms.filter(w => !MINOR.has(w)).map(stem))], kre = key.map(s => new RegExp('\\b' + reEsc(s) + '\\w*', 'i'));
  const need = Math.max(2, Math.ceil(key.length * 0.6));
  const match = s => { if (has(s)) return 1; if (key.length < 2) return 0; const l = fold(String(s || '')), n = kre.filter(re => re.test(l)).length; return n >= need ? 0.5 * n / key.length : 0; };
  const snip = s => { s = String(s || '').replace(/\s+/g, ' '); const l = fold(s); let i = l.indexOf(terms[0]); if (i < 0) for (const k of key) { i = l.indexOf(k); if (i >= 0) break; } i = Math.max(0, i); return (i > 50 ? '…' : '') + s.slice(Math.max(0, i - 50), i + 110) + (i + 110 < s.length ? '…' : ''); };
  const all = await allRecords(), out = { notes: [], sermons: [], tags: [], dict: [] };
  const bookIx = Object.fromEntries(B.map((b, i) => [b.code, i]));
  for (const [key, rec] of Object.entries(all)) {
    if (!rec) continue;
    if (key.startsWith('_sermon/')) { const sc = match([rec.title, rec.speaker, rec.church, rec.series, rec.text, rec.refs, rec.t].join(' ')); if (sc) out.sermons.push({ sc, kind: 'sermon', id: rec.id, label: rec.title || 'Sermon', sub: [rec.date, rec.speaker].filter(Boolean).join(' · '), snippet: snip(rec.t || rec.title) }); continue; }
    const m = key.match(/^(?:(.+)\/)?([1-3A-Z]{3})\.(\d+)$/);
    if (!m || bookIx[m[2]] == null) continue;
    const b = bookIx[m[2]], c = +m[3] - 1, nb = m[1] || 'main';
    if (!inScope(b)) continue;
    for (const n of rec.notes || []) { const sc = match(n.t); if (sc) out.notes.push({ sc, kind: 'note', b, c, v: n.a ? n.a.v : null, nb, id: n.id, snippet: snip(n.t) }); }
    for (const x of rec.texts || []) { const sc = match(x.t); if (sc) out.notes.push({ sc, kind: 'text', b, c, v: x.a ? x.a.v : null, nb, snippet: snip(x.t) }); }
  }
  for (const [k, list] of Object.entries(all._tags || {})) {
    const hit = list.filter(t => has(t.replace(/-/g, ' ')) || has(t) || has(tagName(t))); if (!hit.length) continue;
    const [code, c, v] = k.split('.'), b = bookIx[code];
    if (b != null && inScope(b)) out.tags.push({ kind: 'tag', b, c: +c - 1, v: +v, tags: hit });
  }
  try {
    const idx = await (window.__dictIdx ||= fetch('texts/dict/index.json').then(r => r.json()));
    const KIND = { p: 'person', l: 'place', e: 'dictionary' };
    out.dict = idx.filter(d => has(d[1])).sort((x, y) => (fold(x[1]) === terms.join(' ') ? -1 : 0) - (fold(y[1]) === terms.join(' ') ? -1 : 0) || y[3] - x[3]).slice(0, 25)
      .map(d => ({ kind: 'dict', key: d[0], label: d[1], sub: KIND[d[2]] + (d[3] ? ` · ${d[3]} verse${d[3] === 1 ? '' : 's'}` : '') }));
  } catch { }
  out.notes.sort((x, y) => (x.sc < 1) - (y.sc < 1) || (x.sc < 1 && y.sc - x.sc) || x.b - y.b || x.c - y.c || (x.v || 0) - (y.v || 0));
  out.sermons.sort((x, y) => (x.sc < 1) - (y.sc < 1) || y.sc - x.sc); out.tags.sort((x, y) => x.b - y.b || x.c - y.c || x.v - y.v);
  out.count = out.notes.length + out.sermons.length + out.tags.length + out.dict.length;
  return out;
}
async function updMineCount(q) { const r = await mineSearch(q); if (q === lastQ) $('#rt-mine').textContent = `Mine ${r.count}`; }
async function renderMine(q) {
  const list = $('#rlist'), r = await mineSearch(q);
  if (q !== lastQ || rtab !== 'mine') return;
  const items = [], ref = it => `${B[it.b].name} ${it.c + 1}${it.v ? ':' + it.v : ''}`;
  const sec = (title, arr, row) => arr.length ? `<h4 class="minesec">${title} <span class="fine">${arr.length}</span></h4>` + arr.map(it => { items.push(it); return `<button class="hit" data-i="${items.length - 1}">${row(it)}</button>`; }).join('') : '';
  const hl = s => { let h = esc(s); for (const t of new Set([...fold(q).split(/\s+/).filter(w => w && !MINOR.has(w)), ...fold(q).split(/\s+/).filter(w => w && !MINOR.has(w)).map(stem)])) h = h.replace(new RegExp('\\b(' + reEsc(esc(t)) + '\\w*)', 'gi'), '<mark>$1</mark>'); return h; };
  list.innerHTML = `<p class="fine">Your own notes, sermons and tags${$('#scope').value !== 'all' ? ' (notes and tags in the chosen books)' : ''}, and People &amp; places. Handwriting is under <i>Ink</i>. Commentaries can't be searched: they load a chapter at a time.</p>` +
    sec('Sticky notes &amp; text boxes', r.notes, it => `<b>${ref(it)}</b><span class="fine">${it.kind === 'note' ? 'sticky note' : 'text box'}${it.nb !== 'main' ? ' · other notebook' : ''}${it.sc < 1 ? ' · close match' : ''}</span><br>${hl(it.snippet)}`) +
    sec('Sermons', r.sermons, it => `<b>${esc(it.label)}</b><span class="fine">${esc(it.sub)}${it.sc < 1 ? ' · close match' : ''}</span><br>${hl(it.snippet)}`) +
    sec('Tagged verses', r.tags, it => `<b>${ref(it)}</b><span class="fine">${it.tags.map(t => esc(tagName(t))).join(' · ')}</span><br>${esc(verseText(it.b, it.c + 1, it.v) || '')}`) +
    sec('People &amp; places', r.dict, it => `<b>${esc(it.label)}</b><span class="fine">${esc(it.sub)}</span>`) +
    (r.count ? '' : `<p class="fine">Nothing of yours matches "${esc(q)}".</p>`);
  list.querySelectorAll('.hit').forEach(el => el.onclick = async () => {
    const it = items[+el.dataset.i];
    if (innerWidth < 900) show('results', false);
    if (it.kind === 'dict') { emit('openDict', it.key); return; }
    if (it.kind === 'sermon') { const S = await import('./sermons.js'); const s = S.sermons.find(x => x.id === it.id); if (s) S.openItem({ s, mine: true }); return; }
    if (it.nb && it.nb !== st.nb) { const N = await import('./notebooks.js'); if (N.nbById(it.nb)) await N.switchTo(it.nb); }
    await open(it.b, it.c, it.v || null);
    if (it.kind === 'note') { const p = pageFor(it.b, it.c), n = p && p.notes.find(x => x.id === it.id); if (n) (await import('./notes.js')).openNote(p, n); }
  });
}

// ---- Ink (your handwriting, read on this device by handwriting.js)
async function updHwCount(q) {
  const el = $('#rt-hw');
  if (!hwEnabled()) { el.textContent = 'Ink'; return; }
  const r = await hwSearch(q, inScope, MINOR), n = r.filter(h => !h.close).length, c = r.length - n;
  if (q === lastQ) el.textContent = `Ink ${n}${c ? '+' + c : ''}`; return;
}
async function renderHw(q) {
  const list = $('#rlist');
  if (!hwEnabled()) {
    list.innerHTML = `<div class="sem-off"><p><b>Ink search</b> finds words in your own handwriting: margin notes, sticky notes and sermon pages.</p>
      <p class="fine">Your ink is read into text on this device by a handwriting model (Microsoft TrOCR, about 63 MB, downloaded once). It works offline after that, and nothing leaves the device. Reading happens in the background a line at a time, and new writing is read a little while after you stop. It's imperfect with messy writing, so the search allows for a letter or two being off.</p>
      <button id="hwOn">Turn on ink search</button></div>`;
    $('#hwOn').onclick = () => { hwTurnOn(); renderHw(q); };
    return;
  }
  const s = hwState(), res = (await hwSearch(q, inScope, MINOR)).slice(0, 200), firstClose = res.findIndex(h => h.close);
  if (q !== lastQ || rtab !== 'hw') return;
  const status = s.err ? `<p class="fine">Couldn't read handwriting (${esc(s.err)}). The first time needs an internet connection. <button class="add" id="hwRetry">Try again</button></p>`
    : s.download != null ? `<p class="fine">Downloading the handwriting model… ${s.download}% (first time only)</p>`
    : s.running ? `<p class="fine">Reading your handwriting… ${s.done} of ${s.total} lines. Results fill in as it goes.</p>` : '';
  const where = h => h.sermon ? 'sermon' : h.item.src === 'note' ? 'sticky note' : h.item.z === 'm' ? 'margin' : h.item.z === 'x' ? 'below the chapter' : 'on the text';
  const title = h => {
    if (h.sermon) { const sm = SERMONS().find(x => x.id === h.sermon); return esc(sm ? sm.title || 'Sermon' : 'Sermon'); }
    const nb = h.nb !== 'main' ? NB(h.nb) : null;
    return `${B[h.b].name} ${h.c + 1}${h.item.v ? ':' + h.item.v : ''}${nb ? ` <i class="fine">(${esc(nb.name)})</i>` : ''}`;
  };
  const terms = q.toLowerCase().split(/\s+/).filter(w => w && !MINOR.has(w)).map(reEsc);
  const hl = terms.length ? new RegExp('\\b(' + terms.map(t => t.slice(0, Math.max(3, t.length - 2))).join('|') + ')\\w*', 'gi') : null;
  list.innerHTML = status + (res.length
    ? `<p class="fine">Read from your handwriting, so spelling can be off. ${res.length} line${res.length === 1 ? '' : 's'}.</p>` +
      res.map((h, i) => (i === firstClose ? CLOSE_HEAD : '') + `<button class="hit" data-i="${i}"><b>${title(h)}</b> <span class="fine">${where(h)}</span><br>“${hl ? esc(h.item.t).replace(hl, '<mark>$&</mark>') : esc(h.item.t)}”</button>`).join('')
    : s.running ? '' : `<p class="fine">No handwriting matches "${esc(q)}". ${s.lines ? `${s.lines} lines of your writing have been read so far.` : 'Nothing has been read yet: write something, or wait a moment.'}</p>`);
  const r = $('#hwRetry'); if (r) r.onclick = () => { hwRun(); setTimeout(() => renderHw(q), 300); };
  list.querySelectorAll('.hit').forEach(el => el.onclick = () => openHw(res[+el.dataset.i]));
}
on('hw', () => { if (rtab === 'hw' && lastQ && !$('#results').hidden) { clearTimeout(renderHw.t); renderHw.t = setTimeout(() => renderHw(lastQ), 600); } });
let SERMONS = () => [], NB = () => null;
import('./sermons.js').then(m => SERMONS = () => m.sermons);
import('./notebooks.js').then(m => NB = m.nbById);
async function openHw(h) {
  if (innerWidth < 900) show('results', false);
  if (h.sermon) { const m = await import('./sermons.js'); const sm = m.sermons.find(x => x.id === h.sermon); if (sm) m.openSermon(sm); return; }
  const nbm = await import('./notebooks.js');
  if (st.nb !== h.nb && nbm.nbById(h.nb)) await nbm.switchTo(h.nb);
  await open(h.b, h.c, h.item.v || null);
  const p = pageFor(h.b, h.c);
  if (!p) return;
  if (h.item.src === 'note') {
    const n = p.notes.find(x => x.id === h.item.nid);
    if (n) (await import('./notes.js')).openNote(p, n);
    return;
  }
  // Ring the line on the page for a moment.
  const [x0, y0, x1, y1] = h.item.bb, dy = p.dyOf({ a: h.item.a }), dx = offX(h.item.z || 't');
  const ring = document.createElement('div');
  ring.className = 'hwring';
  Object.assign(ring.style, { left: x0 + dx - 8 + 'px', top: y0 + dy - 8 + 'px', width: x1 - x0 + 16 + 'px', height: y1 - y0 + 16 + 'px' });
  p.el.appendChild(ring);
  setTimeout(() => ring.remove(), 2600);
}

// ---- Original-language search: a Strong's number (G26, H2617) or a Greek/Hebrew word (ἀγάπη, חֶסֶד; accents
// and vowel points don't matter). Lists every verse with that word: Bible text (texts/strongs) and the
// Septuagint (texts/lxxocc). Lemmas from texts/lemmas.json (build_lemmas.py).
const ORIG = /[\u0370-\u03FF\u1F00-\u1FFF\u0590-\u05FF]/;
const isOrig = q => /^\s*[GH]\d{1,5}\s*$/i.test(q) || ORIG.test(q);
const ofold = s => s.normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05C7]/g, '').replace(/ς/g, 'σ').toLowerCase().trim();
let LEMMAS = null;
const lemmas = () => LEMMAS ||= fetch('texts/lemmas.json').then(r => r.json()).catch(e => { LEMMAS = null; throw e; });
const sgroup = id => id[0] + Math.floor(+id.slice(1) / 100);
async function origSearch(q, pick) {
  show('results');
  ['words', 'topics', 'meaning', 'hw'].forEach(t => $('#rt-' + t).classList.toggle('on', t === 'words'));
  $('#rt-words').textContent = 'Original'; $('#rt-topics').textContent = 'Topics'; 
  const list = $('#rlist');
  list.innerHTML = '<p class="fine">Looking up…</p>';
  let all; try { all = await lemmas(); } catch (e) { list.innerHTML = '<p class="fine">Couldn\'t load the word list (needs a connection the first time).</p>'; return; }
  const qs = q.trim(), id = /^[GH]\d+$/i.test(qs) ? qs[0].toUpperCase() + +qs.slice(1) : null, fq = ofold(qs);
  const byUse = (a, b) => (b[4] || 0) - (a[4] || 0);          // most used first (חסד: the noun hesed before the verb)
  let cands = id ? all.filter(l => l[0] === id) : all.filter(l => ofold(l[1]) === fq).sort(byUse);
  if (!id && !cands.length) cands = all.filter(l => ofold(l[1]).startsWith(fq)).sort(byUse).slice(0, 30);
  if (!cands.length) { list.innerHTML = `<p class="fine">No ${ORIG.test(qs) ? 'dictionary form starts with' : 'Strong\'s number'} "${esc(qs)}". Try the word's dictionary form (e.g. <i>ἀγάπη</i>, not <i>ἀγάπην</i>), or a Strong's number like <i>G26</i>.</p>`; return; }
  const cur = cands.find(l => l[0] === pick) || cands[0], sid = cur[0];
  const [st, lx] = await Promise.all([
    fetch(`texts/strongs/${sgroup(sid)}.json`).then(r => r.ok ? r.json() : {}).then(d => d[sid]).catch(() => null),
    fetch(`texts/lxxocc/${sgroup(sid)}.json`).then(r => r.ok ? r.json() : {}).then(d => d[sid] || []).catch(() => []),
  ]);
  if (q !== lastQ) return;
  const seen = new Set(), main = [];
  for (const [b, c, v] of (st && st.r) || []) { const k = `${b}.${c}.${v}`; if (!seen.has(k) && inScope(b)) { seen.add(k); main.push({ b, c: c - 1, v, t: verseText(b, c, v) || '' }); } }
  const lxx = sid[0] === 'G' ? lx.filter(([b]) => inScope(b)).map(([b, c, v]) => ({ b, c: c - 1, v, t: verseText(b, c, v) || '' })) : [];
  const chips = cands.length > 1 ? `<div class="rend">${cands.map(l => `<button class="rchip${l[0] === sid ? ' on' : ''}" data-id="${l[0]}" lang="${l[0][0] === 'H' ? 'he' : 'grc'}">${esc(l[1])} <i>${l[0]}</i></button>`).join('')}</div>` : '';
  const where = sid[0] === 'H' ? 'Old Testament (Hebrew)' : 'New Testament (Greek)';
  const rows = [...main.map(r => ({ ...r, tag: '' })), ...lxx.map(r => ({ ...r, tag: 'LXX' }))];
  list.innerHTML = chips + `<div class="whead"><span class="wo" lang="${sid[0] === 'H' ? 'he' : 'grc'}">${esc(cur[1])}</span><span class="wt">${esc(cur[2])}</span><span class="ws">Strong's ${sid}</span></div>
    <p class="wline"><b>Meaning:</b> ${esc(cur[3])}</p>
    <p class="fine">${main.length} verse${main.length === 1 ? '' : 's'} in the ${where}${sid[0] === 'G' ? `, ${lxx.length} in the Septuagint (Greek OT)` : ''}${$('#scope').value !== 'all' ? ' (in the chosen scope)' : ''}. The BSB's English is shown; tap a verse to open it, or the Words tab in the Study panel for the word itself.</p>` +
    (main.length ? `<h4>${where}</h4>` : '') + main.slice(0, 400).map((r, i) => hitHtml(r, i, esc(r.t))).join('') +
    (lxx.length ? `<h4>Septuagint <span class="fine">(the verse in English Bibles' numbering)</span></h4>` + lxx.slice(0, 400).map((r, i) => hitHtml(r, main.length + i, esc(r.t))).join('') : '');
  bindHits(rows);
  search.words = { res: main, hl: /(?!)/g }; search.topics = [];   // other tabs: nothing for an original-language word
  list.querySelectorAll('[data-id]').forEach(b => b.onclick = () => origSearch(q, b.dataset.id));
}
