// Lettered cross-references: which words of a verse each reference goes with (texts/xrefp, build_xref_phrases.py),
// and the same letters drawn over the page. They are an overlay: the Bible text itself never moves, so ink stays put.
import { esc } from './core.js';

export const words = t => (t || '').match(/[^\s\u2014]+/g) || [];      // split like the build script
export const letter = n => n < 26 ? String.fromCharCode(97 + n) : letter(Math.floor(n / 26) - 1) + letter(n % 26);
const norm = w => w.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
const stem = w => { const m = norm(w).replace(/'s$/, ''), s = m.replace(/(ing|ed|es|s|e)$/, ''); return s.length >= 3 ? s : m; };
const SMALL = new Set("a an the and but or nor for of to in on at by with from into upon as is are was were be been that this these those it its he she they them him her his their my your our me you we us i shall will should would may might have has had did do not no so then there who whom whose which what when if also all one".split(' '));

// parts = [[first word, last word, [indexes into list]], …] -> groups with the strongest reference first;
// references without a phrase come as one group without a letter. list is in order of votes already.
export function groupRefs(parts, list, text) {
  const w = words(text), used = new Set();
  const out = (parts || []).map(([a, z, ids], n) => {
    const refs = ids.filter(i => list[i]); refs.forEach(i => used.add(i));
    const phrase = w.slice(a, z + 1).join(' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return { l: letter(n), a, z, refs, phrase: phrase + (/[.,;:?!”’)]$/.test(w[z] || '') || z >= w.length - 1 ? '' : ' …') };
  }).filter(g => g.refs.length && w[g.a]);
  const rest = list.map((x, i) => i).filter(i => !used.has(i));
  if (rest.length) out.push({ l: '', refs: rest, phrase: '' });
  return out.sort((x, y) => x.refs[0] - y.refs[0]);
}
// The verse with its letters, for the panel.
export function letteredHtml(text, groups) {
  const at = new Map(groups.filter(g => g.l).map(g => [g.a, g.l]));
  let i = 0;
  return (text || '').split(/([\s\u2014]+)/).map(s => {
    if (!s || /^[\s\u2014]/.test(s)) return s;
    const l = at.get(i++);
    return (l ? `<button class="xl" data-xl="${l}" title="References for these words">${l}</button>` : '') + esc(s);
  }).join('');
}
// Where a phrase starts among the words shown on the page: the same place in the BSB; in another translation the
// nearest matching word at about the same place, or -1 (then that letter only shows in the panel).
export function findPhrase(shown, bsb, a, z) {
  if (shown[a] != null && shown.length >= bsb.length && norm(shown[a]) === norm(bsb[a])) return a;
  const S = shown.map(stem), exact = shown.map(norm);
  for (let j = a; j <= z; j++) {
    if (SMALL.has(norm(bsb[j]))) continue;
    const want = stem(bsb[j]), rel = j / bsb.length;
    let best = -1, bd = 0.35;
    S.forEach((s, i) => { const d = Math.abs(i / shown.length - rel); if (s === want && s && d < bd) { bd = d; best = i; } });
    if (best < 0) continue;
    for (let k = j - 1; k >= a && best > 0 && exact[best - 1] === norm(bsb[k]); k--) best--;      // "Out of" before "Egypt"
    return best;
  }
  return -1;
}
let drawn = [];
export function clearLetters() { drawn.forEach(e => e.remove()); drawn = []; }
export function drawLetters(page, v, text, groups) {
  clearLetters();
  const gs = groups.filter(g => g.l); if (!page || !gs.length) return;
  const on = page.pageWords().filter(w => w.v === v), shown = on.map(w => w.t), bsb = words(text), taken = new Set();
  for (const g of gs) {
    const i = findPhrase(shown, bsb, g.a, g.z); if (i < 0 || taken.has(i)) continue;
    taken.add(i);
    const e = document.createElement('span');
    e.className = 'xlt'; e.textContent = g.l; e.setAttribute('aria-hidden', 'true');
    e.style.left = on[i].x0 + 'px'; e.style.top = on[i].top + 'px';
    page.el.append(e); drawn.push(e);
  }
}
