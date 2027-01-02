// Words: the Hebrew/Greek behind a verse (Berean interlinear tables, public domain) and word studies.
//   texts/words/<BOOK>.json   per verse: [[english, order, original, translit, parsing, strongs], ...] in BSB order
//   texts/strongs/<G|H><n/100>.json   per Strong's number: common form, translit, renderings, every occurrence
//   texts/wordsk/<BOOK>.json, texts/strongsk/<G|H><n/100>.json   the same for the KJV (build_kjv_words.py)
//   texts/lex/<G|H><n/100>.json       definitions: [gloss, html] from STEPBible's TBESG/TBESH (build_lexicon.py)
//   texts/lxxwords/<BOOK>.json, texts/lxxocc/G<n/100>.json   OT in the Septuagint (build_lxx_words.py): the
//     Hebrew | LXX switch in OT books. Rahlfs LXX tagging from CATSS/CCAT via Eliran Wong: NON-COMMERCIAL only.
import { hebSyllables } from './hebstress.js';
import { B, NT_START, st, esc, refName } from './core.js';
import { loadBook, shownTranslations, trById, langOf, chapterVerses } from './translations.js';
import { viaHtml, keptNote } from './apibible.js';
import { verseText } from './search.js';
import { toks, markLike, kjvRows, kjvRowAt } from './wordmatch.js';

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
const kjvPieces = async (b, c, v) => ((await loadBook('wordsk', b))[c] || {})[v] || [];
const kjvStudy = async id => (await getJSON(`texts/strongsk/${group(id)}.json`))[id];
const study = async id => (await getJSON(`texts/strongs/${group(id)}.json`))[id];
const HAS_LEX = true;                        // texts/lex/ is built (build_lexicon.py)
const lexicon = async id => { if (!HAS_LEX) return null; try { return (await getJSON(`texts/lex/${group(id)}.json`))[id]; } catch (e) { return null; } };

// Which row (BSB order) a tapped English word belongs to: line the verse's words up with the
// rows' English, allowing for small differences (punctuation, words the table doesn't list).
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

// The row in the Words tab for a word tapped on a page (only BSB and KJV pages are matched word by word).
export async function rowForTap(tr, f) {
  if (lxxOn(f.b) || (tr !== 'bsb' && tr !== 'kjv')) return null;
  const rows = await verseWords(f.b, f.c, f.v);
  if (tr === 'bsb') return rowForToken(rows, f.text, f.k);
  const i = kjvRowAt(rows, await kjvPieces(f.b, f.c, f.v), f.k);
  return i >= rows.length && engTr() !== 'kjv' ? null : i;
}

// ---- rendering
const isHeb = w => w[2] ? /[֐-׿]/.test(w[2]) : w[5][0] === 'H';
export async function renderVerseWords(el, f, sel, on) {
  const ot = f.b < NT_START, lxx = lxxOn(f.b);
  const sw = ot ? `<div class="wsrc" role="group" aria-label="Original text"><button data-src="heb" class="${lxx ? '' : 'on'}">Hebrew</button><button data-src="lxx" class="${lxx ? 'on' : ''}" title="The Septuagint: the Greek Old Testament the New Testament writers often quoted">Greek (LXX)</button></div>` : '';
  const wire = () => el.querySelectorAll('.wsrc [data-src]').forEach(b => b.onclick = () => {
    if (b.dataset.src === src) return;
    src = b.dataset.src; localStorage.setItem('ib.wsrc', src); on.reload();
  });
  const kjv = !lxx && engTr() === 'kjv', name = kjv ? 'KJV' : 'BSB';
  let words = lxx ? await lxxWords(f.b, f.c, f.v) : await verseWords(f.b, f.c, f.v);
  const matched = words.length;
  if (kjv) {
    words = kjvRows(words, await kjvPieces(f.b, f.c, f.v));
    for (const w of words.slice(matched)) w[2] = ((await study(w[5]).catch(() => null)) || {}).f || '';
  }
  if (!words.length) {
    el.innerHTML = sw + `<p class="fine">${lxx ? `The Septuagint has no verse matching ${refName(f.b, f.c)}:${f.v} (its text is shorter or ordered differently here, e.g. in Jeremiah and Proverbs).` : `No word data for ${refName(f.b, f.c)}:${f.v}.`}</p>`;
    wire(); return;
  }
  const heb = !lxx && isHeb(words[0]);
  const ordered = words.map((w, i) => [w, i]).sort((a, b) => a[0][1] - b[0][1]);
  el.innerHTML = sw + `<p class="fine">${lxx ? 'The Septuagint\'s Greek, in its own word order, with a short English gloss for each word.' : heb ? `Hebrew, read right to left, with the ${name}'s English.` : `Greek with the ${name}'s English.`} The middle line is how to say it (stressed syllable in capitals${heb ? ', where the Hebrew marks it' : ''}). Tap a word for its meaning, Strong's number and where else it's used.${kjv ? ' A dash means the KJV\'s word numbers skip that word.' : ''}${words.length > matched ? ` Dashed boxes are KJV words with no match in this ${heb ? 'Hebrew' : 'Greek'} text.` : ''}</p>
    <div class="ilin${heb ? ' rtl' : ''}">${ordered.map(([w, i]) => `<button class="iw${i >= matched ? ' extra' : ''}${i === sel ? ' on' : ''}" data-i="${i}">
      <span class="io" lang="${heb ? 'he' : 'grc'}">${esc(w[2] || w[5])}</span><span class="it" title="How to say it (capitals = the stressed syllable)">${heb ? sayHebrew(w[2], w[3]) : sayGreek(w[2], w[3])}</span>
      <span class="ie">${esc(w[0] || '–')}</span></button>`).join('')}</div>
    <div class="wdetail"></div>`;
  if (lxx) el.insertAdjacentHTML('beforeend', `<p class="fine lcredit">${LXX_CREDIT}</p>`);
  wire();
  el.querySelectorAll('.iw').forEach(b => b.onclick = () => on.select(+b.dataset.i));
  if (sel != null && words[sel]) await renderWord(el.querySelector('.wdetail'), words[sel], f, on, lxx, sel >= matched);
}

// How to say a Greek word: its transliteration split into syllables, the accented one in capitals
// ("ἠγάπησεν", "ēgapēsen" -> ē·GA·pē·sen). The accent mark on the Greek says which syllable; the
// transliteration has the same vowel groups, so the n-th from the end lines up. Falls back to the plain
// transliteration when the counts don't match. Nothing stored: worked out from data the tab already has.
const GV = 'αεηιουω';
const DIPH = ['αι', 'ει', 'οι', 'υι', 'αυ', 'ευ', 'ου', 'ηυ'], TDIPH = ['ai', 'ei', 'oi', 'ui', 'yi', 'au', 'eu', 'ou', 'ēu', 'ay', 'ey', 'oy'];
function greekStress(word) {
  // vowel groups of the Greek word and which one carries the accent (acute, grave or circumflex)
  const chars = [...word.normalize('NFD')], groups = [];
  let cur = null, prev = null;
  for (const ch of chars) {
    const base = ch.toLowerCase().replace('ς', 'σ');
    if (GV.includes(base)) {
      if (cur && prev && DIPH.includes(prev + base)) { cur.s += base; prev = null; continue; }
      cur = { s: base, acc: false }; groups.push(cur); prev = base; continue;
    }
    if (/[\u0300\u0301\u0342]/.test(ch)) { if (cur) cur.acc = true; continue; }
    if (ch === '\u0308') { prev = null; continue; }          // diaeresis: the next vowel starts a new group
    if (/[\u0300-\u036f]/.test(ch)) continue;              // breathings, iota subscript
    cur = null; prev = null;
  }
  const a = groups.findIndex(g => g.acc);
  return a < 0 ? null : { n: groups.length, fromEnd: groups.length - 1 - a };
}
// Hebrew: the stress comes from the chant marks in the text (hebstress.js).
function sayHebrew(word, tr) {
  const { syl, hit } = hebSyllables(word, tr);
  return hit < 0 ? esc(tr || '') : syl.map((x, k) => k === hit ? `<b>${esc(x.toUpperCase())}</b>` : esc(x)).join('·');
}
function sayGreek(greek, tr) {
  const st = greekStress(greek), t = (tr || '').normalize('NFC');
  if (!st || !t) return esc(t);
  // vowel groups in the transliteration (ē, ō count as vowels)
  const isV = c => 'aeiouyēōāīū'.includes(c.toLowerCase());
  const cs = [...t], vg = [];
  for (let i = 0; i < cs.length; i++) {
    if (!isV(cs[i])) continue;
    const last = vg[vg.length - 1];
    if (last && last.end === i && TDIPH.includes((cs[i - 1] + cs[i]).toLowerCase())) { last.end = i + 1; continue; }
    vg.push({ start: i, end: i + 1 });
  }
  if (vg.length !== st.n || vg.length < 2) return esc(t);
  // syllable breaks: one consonant goes with the next vowel; in a cluster the first stays behind
  const cuts = [];
  for (let k = 1; k < vg.length; k++) {
    // consonants between the vowels, with th/ph/ch/ps/rh counted as one sound
    const units = cs.slice(vg[k - 1].end, vg[k].start).join('').match(/th|ph|ch|ps|rh|./gi) || [];
    cuts.push(units.length <= 1 ? vg[k - 1].end : vg[k - 1].end + units[0].length);
  }
  const syl = []; let s0 = 0;
  for (const c of [...cuts, cs.length]) { syl.push(cs.slice(s0, c).join('')); s0 = c; }
  const hit = syl.length - 1 - st.fromEnd;
  return syl.map((x, k) => k === hit ? `<b>${esc(x.toUpperCase())}</b>` : esc(x.toLowerCase())).join('·');
}

// ---- which Bible the verse lists are shown in: the one you're reading ('auto'), or one you pick (ib.wordTr).
// The word-by-word table, the counts and the renderings are the KJV's when that's the one, else the BSB's: only those two
// are matched word by word to the original here.
const english = id => langOf(id, 0) === 'en';
const pick = () => localStorage.getItem('ib.wordTr') || 'auto';
const listTr = () => { const id = pick() === 'auto' ? st.nbTr : pick(); return english(id) ? id : 'bsb'; };
const engTr = () => listTr() === 'kjv' ? 'kjv' : 'bsb';
const trPicker = () => `<div class="wtr"><label>Show verses in <select><option value="auto">This page's Bible (${esc(trById(english(st.nbTr) ? st.nbTr : 'bsb').name)})</option>${
  shownTranslations(pick()).filter(t => english(t.id)).map(t => `<option value="${t.id}"${t.id === pick() ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label><p class="fine" hidden></p></div>`;
const plain = h => { const d = document.createElement('div'); d.innerHTML = h; d.querySelectorAll('sup').forEach(x => x.remove()); return d.textContent.replace(/\s+/g, ' ').trim(); };
// Put the chosen Bible's text into a list of verses ([b, chapter from 1, v] per row; each row's text is in .xt, the BSB's
// until then). Only the rows you scroll to are fetched, four chapters at a time; nothing is kept but what's on screen.
let fills = 0;
const scrollerOf = el => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return null; };
function fillVerses(box, list, note, markOf) {
  const tr = listTr(), my = box.dataset.fill = String(++fills), name = trById(tr).name;
  if (tr === 'bsb') return;
  const chapters = new Map(), waiting = [], keyOf = el => { const at = list[+el.dataset.i]; return `${at[0]}.${at[1] - 1}`; };   // chapter -> its rows, until asked for
  let busy = 0, failed = 0;
  const stop = msg => {
    seen.disconnect(); waiting.length = 0;
    note.hidden = false; note.textContent = `${msg} Showing the BSB for those verses.`;
    box.querySelectorAll('.xt.wait').forEach(x => x.classList.remove('wait'));
  };
  const next = () => {
    while (busy < 4 && waiting.length) {
      const k = waiting.shift(), [b, c] = k.split('.').map(Number), rows = chapters.get(k);
      chapters.delete(k);
      rows.forEach(el => seen.unobserve(el));
      busy++;
      chapterVerses(tr, b, c).then(r => {
        if (box.dataset.fill !== my) return;
        failed = 0;
        for (const el of rows) {
          const at = list[+el.dataset.i], x = el.querySelector('.xt'), h = r.verses[at[2]];
          x.classList.remove('wait');
          x.innerHTML = h ? markOf(plain(h), at) : `<i>Not in the ${esc(name)} at this number.</i>`;
        }
        if (!box.querySelector('.wcred')) box.insertAdjacentHTML('beforeend', `<p class="fine wcred">${r.notice || ''}${r.copyright ? `${esc(name)}: ${esc(r.copyright)} ${viaHtml(r.src)} ${keptNote(r)}` : ''}</p>`);
      }).catch(e => {
        if (box.dataset.fill !== my) return;
        for (const el of rows) el.querySelector('.xt').classList.remove('wait');
        if (!navigator.onLine || ++failed >= 3) stop(e.message);
        else { note.hidden = false; note.textContent = `Some verses couldn't be loaded in the ${name}. Those show the BSB.`; }
      }).finally(() => { busy--; if (box.dataset.fill === my) next(); });
    }
  };
  const seen = new IntersectionObserver(es => {
    if (!box.isConnected || box.dataset.fill !== my) { seen.disconnect(); return; }
    for (const { isIntersecting, target } of es) if (isIntersecting) {
      seen.unobserve(target);
      const k = keyOf(target);
      if (chapters.has(k) && !waiting.includes(k)) waiting.push(k);
    }
    next();
  }, { root: scrollerOf(box), rootMargin: '400px 0px' });      // a little ahead of the scroll
  for (const el of box.querySelectorAll('.xr')) {
    const k = keyOf(el);
    chapters.has(k) ? chapters.get(k).push(el) : chapters.set(k, [el]);
    el.querySelector('.xt').classList.add('wait'); seen.observe(el);
  }
}

async function renderWord(el, w, f, on, lxx = false, extra = false) {
  const [eng, , orig, translit, pcode, id] = w;
  const heb = isHeb(w), wantKjv = engTr() === 'kjv';
  el.innerHTML = '<p class="fine">Loading…</p>';
  const [pmap, own, lex, locc, ks] = await Promise.all([lxx ? lxxParsing() : parsing(), id ? study(id).catch(() => null) : null, id ? lexicon(id) : null, lxx && id ? lxxOcc(id) : null, wantKjv && id ? kjvStudy(id).catch(() => null) : null]);
  const s = ks ? { f: (own || {}).f || id, t: (own || {}).t || '', e: ks.e, r: ks.r } : own, name = ks ? 'KJV' : 'BSB';
  const parse = (pmap[pcode] || pcode || '').split(lxx ? ', ' : ' | ').filter(Boolean);
  let html = `<div class="whead"><span class="wo" lang="${heb ? 'he' : 'grc'}">${esc(orig || id)}</span><span class="wt">${esc(translit)}</span>
    ${id ? `<span class="ws">Strong's ${esc(id)}</span>` : ''}</div>
    <p class="wline"><b>Here:</b> “${esc(eng || '(not translated separately)')}”${parse.length ? ' · ' + parse.map(esc).join(' + ') : ''}</p>`;
  if (extra) html += `<p class="fine">No match in this verse's ${heb ? 'Hebrew' : 'Greek'} text, so the word above is its most common form.${heb ? '' : ' The KJV was translated from a slightly different Greek text.'}</p>`;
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
    html += trPicker();
    if (lxx) html += lxxSection(locc);
    html += `<p class="wline">${lxx ? '<b>In the New Testament:</b> ' : ''}<b>${esc(s.f)}</b>${s.t ? ` (${esc(s.t)})` : ''} (most common form) is used <b>${s.r.length}</b> time${s.r.length === 1 ? '' : 's'}. The ${name} translates it:</p>
      <div class="rend">${top.slice(0, 14).map(([i, n]) => `<button class="rchip" data-e="${i}">${esc(s.e[i])} <i>${n}</i></button>`).join('')}${top.length > 14 ? `<span class="fine">+${top.length - 14} more</span>` : ''}</div>
      ${listTr() === name.toLowerCase() ? '' : `<p class="fine">${wantKjv ? 'The KJV\'s word numbers skip this word, so this is the BSB.' : `Counted in the BSB: the ${esc(trById(listTr()).name)} isn't matched word by word to the original here. The BSB and KJV are.`}</p>`}
      <div class="occ"></div>`;
  }
  if (lxx && !s) html += (locc && locc.length ? trPicker() : '') + lxxSection(locc) + (id ? '<p class="fine">Not used in the New Testament.</p>' : '<p class="fine">This word has no Strong\'s number (often a name), so it can\'t be traced elsewhere.</p>');
  el.innerHTML = html;
  const note = el.querySelector('.wtr .fine'), redraw = [];     // the lists to draw again for another translation
  const sel = el.querySelector('.wtr select');
  if (sel) sel.onchange = () => { localStorage.setItem('ib.wordTr', sel.value); if (!lxx || s) return on.redo(); note.hidden = true; redraw.forEach(d => d()); };
  if (lxx && locc && locc.length) redraw.push(wireLxx(el, locc, f, on, note));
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
      list.slice(0, shown).map((r, i) => `<button class="xr${r[0] === f.b && r[1] === f.c + 1 && r[2] === f.v ? ' here' : ''}" data-i="${i}"><b>${B[r[0]].name} ${r[1]}:${r[2]}</b><span class="xt">${hl(verseText(r[0], r[1], r[2]) || '', s.e[r[3]])}</span></button>`).join('') +
      (list.length > shown ? `<button class="add" id="occMore">Show more (${list.length - shown} left)</button>` : '');
    occ.querySelectorAll('.xr').forEach(b => b.onclick = () => { const r = list[+b.dataset.i]; on.go(r[0], r[1] - 1, r[2]); });
    const more = occ.querySelector('#occMore'); if (more) more.onclick = () => { shown += 100; draw(); };
    const all = occ.querySelector('#occAll'); if (all) all.onclick = () => { filter = null; shown = 40; draw(); };
    fillVerses(occ, list, note, (t, r) => markLike(t, s.e[r[3]]));
  };
  el.querySelectorAll('.rchip').forEach(b => b.onclick = () => { filter = +b.dataset.e; shown = 40; draw(); occ.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  redraw.push(draw); draw();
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

// Septuagint occurrences of a Strong's number: verse list, in the English you picked.
function lxxSection(locc) {
  if (!locc || !locc.length) return '';
  return `<div class="locc"><h4>In the Septuagint <span class="fine">${locc.length} verse${locc.length === 1 ? '' : 's'}</span></h4><div class="loccl"></div></div>`;
}
function wireLxx(el, locc, f, on, note) {
  const box = el.querySelector('.loccl'); if (!box) return;
  let shown = 15;
  const draw = () => {
    box.innerHTML = locc.slice(0, shown).map(([b, c, v], i) => `<button class="xr${b === f.b && c === f.c + 1 && v === f.v ? ' here' : ''}" data-i="${i}"><b>${B[b].name} ${c}:${v}</b><span class="xt">${esc(verseText(b, c, v) || '')}</span></button>`).join('') +
      (locc.length > shown ? `<button class="add lmore">Show more (${locc.length - shown} left)</button>` : '');
    box.querySelectorAll('.xr').forEach(x => x.onclick = () => { const [b, c, v] = locc[+x.dataset.i]; on.go(b, c - 1, v); });
    const m = box.querySelector('.lmore'); if (m) m.onclick = () => { shown += 60; draw(); };
    fillVerses(box, locc, note, t => esc(t));
  };
  draw();
  return draw;
}
