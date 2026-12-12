// Words: the Hebrew/Greek behind a verse (Berean interlinear tables, public domain) and word studies.
//   texts/words/<BOOK>.json   per verse: [[english, order, original, translit, parsing, strongs], ...] in BSB order
//   texts/strongs/<G|H><n/100>.json   per Strong's number: common form, translit, renderings, every occurrence
//   texts/lex/<G|H><n/100>.json       definitions: [gloss, html] from STEPBible's TBESG/TBESH (build_lexicon.py)
//   texts/lxxwords/<BOOK>.json, texts/lxxocc/G<n/100>.json   OT in the Septuagint (build_lxx_words.py): the
//     Hebrew | LXX switch in OT books. Rahlfs LXX tagging from CATSS/CCAT via Eliran Wong: NON-COMMERCIAL only.
import { B, NT_START, esc, refName } from './core.js';
import { loadBook } from './translations.js';
import { verseText } from './search.js';

const cache = new Map();
const getJSON = url => {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { cache.delete(url); throw e; }));
  return cache.get(url);
};
const group = id => id[0] + Math.floor(+id.slice(1) / 100);
export const verseWords = async (b, c, v) => ((await loadBook('words', b))[c] || {})[v] || [];
export const parsing = () => getJSON('texts/words/parsing.json').catch(() => ({}));
// OT books: show the Hebrew (default) or the Septuagint's Greek. Remembered in "ib.wsrc".
let src = localStorage.getItem('ib.wsrc') === 'lxx' ? 'lxx' : 'heb';
export const lxxOn = b => b < NT_START && src === 'lxx';
const lxxWords = async (b, c, v) => ((await loadBook('lxxwords', b))[c] || {})[v] || [];
const lxxParsing = () => getJSON('texts/lxxwords/parsing.json').catch(() => ({}));
const lxxOcc = async id => { try { return (await getJSON(`texts/lxxocc/${group(id)}.json`))[id] || []; } catch (e) { return []; } };
const LXX_CREDIT = 'Septuagint (Rahlfs 1935) tagging: Eliran Wong, LXX-Rahlfs-1935 (CC BY-NC-SA 4.0), from the CATSS/CCAT morphological LXX (University of Pennsylvania); Strong\'s numbers from the Open Scriptures Septuagint Project. Non-commercial use.';
const study = async id => (await getJSON(`texts/strongs/${group(id)}.json`))[id];
const HAS_LEX = true;                        // texts/lex/ is built (build_lexicon.py)
const lexicon = async id => { if (!HAS_LEX) return null; try { return (await getJSON(`texts/lex/${group(id)}.json`))[id]; } catch (e) { return null; } };

// Which row (BSB order) a tapped English word belongs to: line the verse's words up with the
// rows' English, allowing for small differences (punctuation, words the table doesn't list).
const toks = s => (s.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) || []);
export function rowForToken(words, verseTextStr, k) {
  const page = toks(verseTextStr), frag = [];
  words.forEach((w, i) => toks(w[0]).forEach(t => frag.push([t, i])));
  let i = 0, j = 0;
  while (i < page.length && j < frag.length) {
    if (page[i] === frag[j][0]) { if (i === k) return frag[j][1]; i++; j++; continue; }
    const ahead = frag.slice(j, j + 4).findIndex(f => f[0] === page[i]);
    if (ahead > 0) { j += ahead; continue; }                 // table words the page doesn't show
    if (i === k) return null;                                  // a word the table doesn't list
    i++;                                                       // page word the table doesn't list
  }
  return null;
}

// ---- rendering
const isHeb = w => /[֐-׿]/.test(w[2]);
export async function renderVerseWords(el, f, sel, on) {
  const ot = f.b < NT_START, lxx = lxxOn(f.b);
  const sw = ot ? `<div class="wsrc" role="group" aria-label="Original text"><button data-src="heb" class="${lxx ? '' : 'on'}">Hebrew</button><button data-src="lxx" class="${lxx ? 'on' : ''}" title="The Septuagint: the Greek Old Testament the New Testament writers often quoted">Greek (LXX)</button></div>` : '';
  const wire = () => el.querySelectorAll('.wsrc [data-src]').forEach(b => b.onclick = () => {
    if (b.dataset.src === src) return;
    src = b.dataset.src; localStorage.setItem('ib.wsrc', src); on.reload();
  });
  const words = lxx ? await lxxWords(f.b, f.c, f.v) : await verseWords(f.b, f.c, f.v);
  if (!words.length) {
    el.innerHTML = sw + `<p class="fine">${lxx ? `The Septuagint has no verse matching ${refName(f.b, f.c)}:${f.v} (its text is shorter or ordered differently here, e.g. in Jeremiah and Proverbs).` : `No word data for ${refName(f.b, f.c)}:${f.v}.`}</p>`;
    wire(); return;
  }
  const heb = !lxx && isHeb(words[0]);
  const ordered = words.map((w, i) => [w, i]).sort((a, b) => a[0][1] - b[0][1]);
  el.innerHTML = sw + `<p class="fine">${lxx ? 'The Septuagint\'s Greek, in its own word order, with a short English gloss for each word.' : heb ? 'Hebrew, read right to left, with the BSB\'s English.' : 'Greek with the BSB\'s English.'} Tap a word for its meaning and where else it's used.</p>
    <div class="ilin${heb ? ' rtl' : ''}">${ordered.map(([w, i]) => `<button class="iw${i === sel ? ' on' : ''}" data-i="${i}">
      <span class="io" lang="${heb ? 'he' : 'grc'}">${esc(w[2])}</span><span class="it">${esc(w[3])}</span>
      <span class="ie">${esc(w[0] || '–')}</span><span class="is">${esc(w[5])}</span></button>`).join('')}</div>
    <div class="wdetail"></div>`;
  if (lxx) el.insertAdjacentHTML('beforeend', `<p class="fine lcredit">${LXX_CREDIT}</p>`);
  wire();
  el.querySelectorAll('.iw').forEach(b => b.onclick = () => on.select(+b.dataset.i));
  if (sel != null && words[sel]) await renderWord(el.querySelector('.wdetail'), words[sel], f, on, lxx);
}

async function renderWord(el, w, f, on, lxx = false) {
  const [eng, , orig, translit, pcode, id] = w;
  const heb = isHeb(w);
  el.innerHTML = '<p class="fine">Loading…</p>';
  const [pmap, s, lex, locc] = await Promise.all([lxx ? lxxParsing() : parsing(), id ? study(id).catch(() => null) : null, id ? lexicon(id) : null, lxx && id ? lxxOcc(id) : null]);
  const parse = (pmap[pcode] || pcode || '').split(lxx ? ', ' : ' | ').filter(Boolean);
  let html = `<div class="whead"><span class="wo" lang="${heb ? 'he' : 'grc'}">${esc(orig)}</span><span class="wt">${esc(translit)}</span>
    ${id ? `<span class="ws">Strong's ${esc(id)}</span>` : ''}</div>
    <p class="wline"><b>Here:</b> “${esc(eng || '(not translated separately)')}” · ${parse.map(esc).join(' + ') || ''}</p>`;
  if (lex) {
    // Short entries open; long ones (Abbott-Smith can run a page) start folded under the one-line meaning.
    const [gloss, body] = lex, long = body.length > 700;
    html += `<div class="wlex">${gloss ? `<p class="wline"><b>Meaning:</b> ${esc(gloss)}</p>` : ''}${body ? `<details${long ? '' : ' open'}><summary>${long ? 'Full definition' : 'Definition'}</summary><div class="lbody">${body}</div></details>` : ''}
      <p class="fine lcredit">${heb ? 'Brief lexicon based on BDB' : 'Brief lexicon based on Abbott-Smith'}, STEPBible.org / Tyndale House (CC BY 4.0)</p></div>`;
  }
  if (s) {
    const counts = new Map();
    for (const r of s.r) counts.set(r[3], (counts.get(r[3]) || 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    if (lxx) html += lxxSection(locc);
    html += `<p class="wline">${lxx ? '<b>In the New Testament:</b> ' : ''}<b>${esc(s.f)}</b> (${esc(s.t)}) (most common form) is used <b>${s.r.length}</b> time${s.r.length === 1 ? '' : 's'}. The BSB translates it:</p>
      <div class="rend">${top.slice(0, 14).map(([i, n]) => `<button class="rchip" data-e="${i}">${esc(s.e[i])} <i>${n}</i></button>`).join('')}${top.length > 14 ? `<span class="fine">+${top.length - 14} more</span>` : ''}</div>
      <div class="occ"></div>`;
  }
  if (lxx && !s) html += lxxSection(locc) + (id ? '<p class="fine">Not used in the New Testament.</p>' : '<p class="fine">This word has no Strong\'s number (often a name), so it can\'t be traced elsewhere.</p>');
  el.innerHTML = html;
  if (lxx && locc && locc.length) wireLxx(el, locc, f, on);
  el.querySelectorAll('.lref').forEach(a => a.onclick = () => {   // verse references in the definition
    const [b, c, v] = a.dataset.r.split('.').map(Number);
    if (B[b] && c >= 1 && c <= B[b].ch.length) on.go(b, c - 1, v || null);
  });
  if (!s) return;
  let filter = null, shown = 40;
  const occ = el.querySelector('.occ');
  const draw = () => {
    const list = filter == null ? s.r : s.r.filter(r => r[3] === filter);
    const hl = (t, e) => { const i = e && e !== '–' ? t.toLowerCase().indexOf(e) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + e.length)) + '</mark>' + esc(t.slice(i + e.length)); };
    occ.innerHTML = `<h4>${filter == null ? 'Every occurrence' : `Translated “${esc(s.e[filter])}”`} <span class="fine">${list.length}</span>${filter != null ? ' <button class="mini" id="occAll">show all</button>' : ''}</h4>` +
      list.slice(0, shown).map((r, i) => `<button class="xr${r[0] === f.b && r[1] === f.c + 1 && r[2] === f.v ? ' here' : ''}" data-i="${i}"><b>${B[r[0]].name} ${r[1]}:${r[2]}</b>${hl(verseText(r[0], r[1], r[2]) || '', s.e[r[3]])}</button>`).join('') +
      (list.length > shown ? `<button class="add" id="occMore">Show more (${list.length - shown} left)</button>` : '');
    occ.querySelectorAll('.xr').forEach(b => b.onclick = () => { const r = list[+b.dataset.i]; on.go(r[0], r[1] - 1, r[2]); });
    const more = occ.querySelector('#occMore'); if (more) more.onclick = () => { shown += 100; draw(); };
    const all = occ.querySelector('#occAll'); if (all) all.onclick = () => { filter = null; shown = 40; draw(); };
  };
  el.querySelectorAll('.rchip').forEach(b => b.onclick = () => { filter = +b.dataset.e; shown = 40; draw(); occ.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  draw();
}

// The word under a screen point on a page: { v, k (word index in the verse), text (the verse as shown) }.
export function wordAtPoint(x, y) {
  let node, off;
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
  else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
  if (!node || node.nodeType !== 3 || !node.parentElement || node.parentElement.closest('sup, h1, h2')) return null;
  const textEl = node.parentElement.closest('.text');
  if (!textEl || !/[A-Za-z0-9]/.test(node.textContent.slice(Math.max(0, off - 1), off + 1))) return null;
  const walk = document.createTreeWalker(textEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let v = 0, text = '', prefix = null;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.nodeType === 1) {
      if (n.matches('sup[data-v]')) { if (prefix != null) break; v = +n.dataset.v; text = ''; }
      continue;
    }
    if (n.parentElement.closest('sup, h2')) continue;
    if (n === node) { const rest = n.textContent.slice(off).match(/^[A-Za-z0-9'’]*/)[0]; prefix = text + n.textContent.slice(0, off) + rest; }
    text += n.textContent;
  }
  if (prefix == null || !v) return null;
  return { v, k: toks(prefix).length - 1, text };
}

// Septuagint occurrences of a Strong's number: verse list (shown with the BSB's English for the verse).
function lxxSection(locc) {
  if (!locc || !locc.length) return '';
  return `<div class="locc"><h4>In the Septuagint <span class="fine">${locc.length} verse${locc.length === 1 ? '' : 's'}</span></h4><div class="loccl"></div></div>`;
}
function wireLxx(el, locc, f, on) {
  const box = el.querySelector('.loccl'); if (!box) return;
  let shown = 15;
  const draw = () => {
    box.innerHTML = locc.slice(0, shown).map(([b, c, v], i) => `<button class="xr${b === f.b && c === f.c + 1 && v === f.v ? ' here' : ''}" data-i="${i}"><b>${B[b].name} ${c}:${v}</b>${esc(verseText(b, c, v) || '')}</button>`).join('') +
      (locc.length > shown ? `<button class="add lmore">Show more (${locc.length - shown} left)</button>` : '');
    box.querySelectorAll('.xr').forEach(x => x.onclick = () => { const [b, c, v] = locc[+x.dataset.i]; on.go(b, c - 1, v); });
    const m = box.querySelector('.lmore'); if (m) m.onclick = () => { shown += 60; draw(); };
  };
  draw();
}
