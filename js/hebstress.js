// How to say a Hebrew word: the stressed syllable of its transliteration in capitals ("bə·rê·šîṯ" -> bə·rê·ŠÎṮ).
// The Hebrew text has its chant marks (te'amim), and nearly all of them sit on the stressed syllable. The exceptions are
// handled below; when a mark can't tell (or the word has none, e.g. before a hyphen), there is no stress: a plain word
// rather than a guess. Pure functions (test.html checks them).
//   pashta        always on the last letter: a second one (or a qadma) marks the stress if it isn't the last syllable
//   segolta, zarqa, telisha qetana (last letter) and dehi, telisha gedola, geresh muqdam (first letter): don't tell,
//                 though a first-letter one can come with a second mark that does
//   yetiv         on the first letter, and only used when that syllable is stressed
//   silluq        looks the same as the meteg (a lesser stress): it counts only in the last word of a verse
const PASHTA = '\u0599', QADMA = '\u05a8', METEG = '\u05bd';
const LAST = /[\u0592\u0598\u05ae\u05a9]/, FIRST = /[\u05ad\u05a0\u059d]/, MARK = /[\u0591-\u05ae]/;
const VOWEL = /[\u05b1-\u05bb\u05c7]/, SHVA = '\u05b0', DAGESH = '\u05bc', VAV = '\u05d5';

// -> {n: full vowels in the word, at: which one is stressed} or null. Shvas aren't counted: some are silent.
export function hebStress(word) {
  const L = [];                                               // letters, each with its points and marks
  for (const ch of word) /[\u05d0-\u05ea]/.test(ch) ? L.push({ c: ch, m: '' }) : L.length && (L[L.length - 1].m += ch);
  if (!L.length || /\u05be./.test(word)) return null;         // two words joined by a hyphen in one entry
  let n = 0;
  L.forEach((l, i) => {
    const own = [...l.m].some(x => VOWEL.test(x)), before = L[i - 1];
    const shuruk = l.c === VAV && !own && !l.m.includes(SHVA) && l.m.includes(DAGESH) && !(before && [...before.m].some(x => VOWEL.test(x)));
    l.v = own || shuruk ? n++ : -1;
  });
  if (!n) return null;
  const with_ = f => L.map((l, i) => [...l.m].some(f) ? i : -1).filter(i => i >= 0);
  const clear = with_(x => MARK.test(x) && !LAST.test(x) && !FIRST.test(x) && x !== PASHTA), pash = with_(x => x === PASHTA);
  // The last word of a verse: its last meteg-shaped mark is the silluq, unless it sits too early to be the stress.
  let silluq = null;
  if (word.includes('\u05c3')) { const s = with_(x => x === METEG), at = s.length ? L.slice(s[s.length - 1]).find(l => l.v >= 0) : null; if (at) silluq = at.v >= n - 2 ? s[s.length - 1] : -1; }
  let i = -1, last = false;
  if (pash.length) { const q = with_(x => x === QADMA); if (pash.length > 1) i = pash[0]; else if (q.length) i = q[q.length - 1]; else last = true; }
  else if (with_(x => LAST.test(x)).length) return null;
  else if (silluq != null) { if (silluq < 0) return null; i = silluq; }
  else if (clear.length) i = clear[clear.length - 1];
  else return null;
  if (last) {                                                 // the last syllable; a slipped-in "a" before a final guttural isn't one
    const e = L[L.length - 1];
    return { n, at: n > 1 && /[\u05d7\u05e2\u05d4]/.test(e.c) && e.m.includes('\u05b7') ? n - 2 : n - 1 };
  }
  if (i < 0) return null;
  for (let j = i; j < L.length; j++) if (L[j].v >= 0) return { n, at: L[j].v };      // the vowel may be written on the next letter (a vav)
  return null;
}
// The transliteration's syllables and which is stressed (-1: not known).
export function hebSyllables(word, tr) {
  const syl = (tr || '').normalize('NFC').split('·'), st = syl.length > 1 && hebStress(word);
  if (!st) return { syl, hit: -1 };
  if (/^yah·weh$/i.test(syl.join('·'))) return { syl, hit: 1 };     // written with the vowels of "Adonai", so they can't be counted
  const full = []; syl.forEach((s, k) => { for (const c of s.normalize('NFD').toLowerCase().match(/[aeiou]/g) || []) full.push(k); });
  return { syl, hit: full.length === st.n ? full[st.at] : -1 };
}
