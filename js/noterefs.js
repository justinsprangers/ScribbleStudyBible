// Passages mentioned in a translation's footnotes: finds them ("Deut. 8:3", "Isaiah 9:1,2", "see also verse 14"),
// turns them into links, and tells reference notes (Cross-refs tab) from notes about the wording (Parallel tab).
// Every Bible's notes go through this, so they all behave the same. test.html checks it.
import { B } from './core.js';

// Short forms the Bibles use, by book code (besides the full name).
const SHORT = { GEN: 'gen gn', EXO: 'exod exo ex', LEV: 'lev lv', NUM: 'num nm', DEU: 'deut dt', JOS: 'josh jos', JDG: 'judg jdg', RUT: 'ruth ru',
  '1SA': '1sam 1sm 1sa', '2SA': '2sam 2sm 2sa', '1KI': '1kgs 1kg 1kin 1ki', '2KI': '2kgs 2kg 2kin 2ki', '1CH': '1chron 1chr 1ch', '2CH': '2chron 2chr 2ch',
  EZR: 'ezr', NEH: 'neh', EST: 'esth est', JOB: 'jb', PSA: 'psalms pss ps psa', PRO: 'prov prv pr', ECC: 'eccles eccl ecc ec', SNG: 'song sg songofsongs songofsolomon',
  ISA: 'isa is', JER: 'jer jr', LAM: 'lam lm', EZK: 'ezek ezk', DAN: 'dan dn', HOS: 'hos', JOL: 'jl', AMO: 'am', OBA: 'obad ob', JON: 'jon', MIC: 'mic mi', NAM: 'nah',
  HAB: 'hab', ZEP: 'zeph zph', HAG: 'hag hg', ZEC: 'zech zch zec', MAL: 'mal', MAT: 'matt mt', MRK: 'mk', LUK: 'lk', JHN: 'jn', ACT: 'ac', ROM: 'rom rm',
  '1CO': '1cor 1co', '2CO': '2cor 2co', GAL: 'gal', EPH: 'eph', PHP: 'phil php', COL: 'col', '1TH': '1thess 1thes 1th', '2TH': '2thess 2thes 2th', '1TI': '1tim 1tm',
  '2TI': '2tim 2tm', TIT: 'ti', PHM: 'philem phlm phm', HEB: 'heb', JAS: 'jas jms', '1PE': '1pet 1pt', '2PE': '2pet 2pt', '1JN': '1jn', '2JN': '2jn', '3JN': '3jn', REV: 'rev rv' };
const norm = s => s.toLowerCase().replace(/^(i{1,3})(?=\s)/, m => m.length).replace(/[^a-z0-9]/g, '');
let full = null, short = null;
function bookOf(name, needFull) {
  if (!full) {
    full = new Map(B.map((b, i) => [norm(b.name), i])); short = new Map();
    full.set('psalms', full.get('psalm') ?? full.get('psalms')).set('psalm', full.get('psalms'));
    B.forEach((b, i) => (SHORT[b.code] || '').split(' ').forEach(s => s && short.set(s, i)));
  }
  const n = norm(name); return full.get(n) ?? (needFull ? undefined : short.get(n));
}
const RANGE = '(?:\\s?[-–—]\\s?(\\d{1,3})(?::(\\d{1,3}))?)?';
const FIND = new RegExp(
  `((?:\\b(?:[1-3]|I{1,3})\\s?)?\\b[A-Z][a-z]+(?: of (?:Songs|Solomon))?)\\.?\\s+(\\d{1,3})(?!\\d|,\\d{3})(?::(\\d{1,3}))?${RANGE}` +     // Deut. 8:3-5, Psalm 91
  `|(?<![\\d:.])(\\d{1,3}):(\\d{1,3})${RANGE}` +                                                                                            // 1:11 (this book)
  `|\\b(?:[Vv]erses?|[Vv]v?\\.?)\\s+(\\d{1,3})(?!\\d)${RANGE}` +                                                                             // verse 14 (this chapter)
  `|(?<![\\d:.])(\\d{1,3})(?!\\d|:|,\\d{3})${RANGE}(?=\\s*(?:$|[.,;)\\]]|and\\b|or\\b|&))`, 'g');                                           // the 12 in "91:11,12"

// at = the passage the note is on ({b, c}, c 0-based). -> the note's html with every passage as
// <a class="lref" data-r="b.c.v" or "b.c.v-b.c.v">, b 0-65, c from 1, v 0 = the whole chapter.
export function linkNote(html, at) {
  return html.replace(/<\/?a\b[^>]*>/g, '').split(/(<[^>]+>)/).map(s => s[0] === '<' ? s : linkText(s, at)).join('');
}
function linkText(s, at) {
  let out = '', done = 0, last = null, m;                  // last: {b, c, v, end} of the passage just before
  FIND.lastIndex = 0;
  while ((m = FIND.exec(s))) {
    let b = at.b, c = at.c + 1, v = 0, z, z2;
    if (m[1]) {
      b = bookOf(m[1], !m[3]);
      if (b === undefined) { FIND.lastIndex = m.index + m[1].length; continue; }        // "See 2 Samuel 7": not the book of See
      if (m[3]) { c = +m[2]; v = +m[3]; } else if (B[b].ch.length === 1) { c = 1; v = +m[2]; } else c = +m[2];
      [z, z2] = [m[4], m[5]];
    } else if (m[6]) { c = +m[6]; v = +m[7]; [z, z2] = [m[8], m[9]]; if (last && /^\s*(?:[,;]|,?\s*and|&amp;)\s*$/.test(s.slice(last.end, m.index))) b = last.b; }
    else if (m[10]) { v = +m[10]; [z, z2] = [m[11], m[12]]; }
    else {                                                 // a bare number only counts right after a passage
      if (!last || !/^\s*(?:,|,?\s*and|,?\s*or|&amp;)\s*$/.test(s.slice(last.end, m.index))) continue;
      b = last.b; if (last.v) { c = last.c; v = +m[13]; } else c = +m[13];
      [z, z2] = [m[14], m[15]];
    }
    if (c < 1 || c > B[b].ch.length || v > 176) continue;
    let r = `${b}.${c}.${v}`;
    if (z2) r += `-${b}.${z}.${z2}`; else if (z && v && +z > v) r += `-${b}.${c}.${z}`;
    const end = m.index + m[0].length;
    out += s.slice(done, m.index) + `<a class="lref" data-r="${r}">${m[0]}</a>`;
    done = end; last = { b, c, v, end };
  }
  return out + s.slice(done);
}
export const refsIn = linked => [...linked.matchAll(/data-r="([^"]+)"/g)].map(m => m[1]);
// "Deut. 8:3", "Cited in Acts 3:25", "See Isaiah 9:1 (Greek version)": only points to other passages. A note that says
// anything about the words themselves ("Or rest", "LXX (see also Gen 10:3); Hebrew Riphath") is a wording note.
const POINT = new Set('see also cited quoted quotes quote quotation from in and or here the a an at to of is this cf cp compare similarly with parallel passage passages text verse verses twice both note'.split(' '));
const VERSION = new Set('greek version septuagint lxx'.split(' '));
// The passages a note connects its verse to: all of them in a reference note, only "cited in ..." in a wording note.
// Verses in a row ("91:11,12") come back as one passage.
export const connects = linked => joinRuns(isRefNote(linked) ? refsIn(linked) : [...linked.matchAll(/\b(?:cited|quoted) in ([^;]*)/gi)].flatMap(m => refsIn(m[1])));
function joinRuns(list) {
  const out = [];
  for (const r of list) {
    const p = out[out.length - 1], [a, z] = p ? [p.split('-')[0], p.split('-')[1] || p] : [], n = z && z.split('.');
    if (p && +n[2] && r === `${n[0]}.${n[1]}.${+n[2] + 1}`) out[out.length - 1] = a + '-' + r; else out.push(r);
  }
  return out;
}
// Does passage r (one link) lie inside passage big?
export function covers(big, r) {
  const n = s => { const [b, c, v] = s.split('.').map(Number); return b * 1e6 + c * 1e3 + v; }, ends = s => { const [a, z] = s.split('-'); return [n(a), n(z || a)]; };
  const [a, z] = ends(big), [x, y] = ends(r); return a <= x && y <= z;
}
export function isRefNote(linked) {
  const i = linked.indexOf('<a class="lref"'); if (i < 0) return false;
  const words = s => s.replace(/<a class="lref".*?<\/a>/g, ' ').replace(/<[^>]+>|&\w+;/g, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words(linked.slice(0, i)).every(w => POINT.has(w)) && words(linked.slice(i)).every(w => POINT.has(w) || VERSION.has(w));
}
