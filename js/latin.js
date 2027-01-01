// Calvin's commentaries print his own Latin translation of the passage after each English verse ("4. But God, who is
// rich in mercy... 4. Deus autem, qui dives est..."). withoutLatin() leaves those paragraphs out. The explanation, the
// English verses, footnotes and quoted poems stay. The data files aren't changed. No imports: test.html checks it.
const words = s => new Set(s.split(' '));
const EN = words('the of and that he for with not be which they but it as ye you your their them him who shall will have hath are was were unto from by this all we our us my thou thy thee on when what if there so then no also or had did let has been into out more one may would should upon these those her she than how now god lord');
const LA = words('et non qui quae quod ad ut est cum sed ex per de sunt enim autem ne nec si eius ejus vos nos vobis nobis quum quia ab deus dei deo deum domini dominus christi christo christum iesu jesu sicut omnes omnia te se ego tu hoc haec quem quam vel etiam nam ergo atque ac eum ei eo eos meus mea tuus tua suis suum suam sua illi ille illis esse erat fuit sit ipse ipsum ipsos neque super quoque igitur itaque jehova vero vester vestra dixit ecce ita nisi inter sine an aut dicit');
const ENDING = /(?:us|um|is|it|nt|ae|am|em|os|as|ibus|i|te|ti|ere|ur|ns|ntes|ndo)$/;
// again: the paragraph has the same verse number as the one before it, as the Latin does, so no English is enough.
export function isLatin(p, again) {
  if (/^\s*["“\[]/.test(p) || /^\s*[1-3]?\s?[A-Z][a-z]+(?: of [A-Z][a-z]+)? \d+:\d+[\d:,;\s–-]*$/.test(p)) return false;      // a quotation, a footnote, a heading ("Amos 1:3-5")
  const w = p.replace(/\[\d+\]/g, '').toLowerCase().match(/[a-z\u00e0-\u024f?]+/g) || [], n = w.filter(x => x !== '?').length;
  if (!n) return false;
  const en = w.filter(x => EN.has(x)).length, la = w.filter(x => LA.has(x)).length, end = w.filter(x => ENDING.test(x)).length;
  if (en > n * 0.08) return false;
  if (again && n > 2) return true;
  return /^\s*[l\d]+\s?[.,:;]?\s/.test(p) ? la >= n * 0.1 || end >= n * 0.35 : n > 3 && la >= 2 && (la >= n * 0.12 || end >= n * 0.5);      // a numbered verse, or a stray one without its number
}
export function withoutLatin(text) {
  const ps = text.split('\n\n'), f = ps.findIndex(p => /^\s*Footnotes:?\s*$/.test(p)), end = f < 0 ? ps.length : f;
  const num = p => (/^\s*(\d+)\s?[.,:;]?\s/.exec(p || '') || [])[1];
  return ps.filter((p, i) => i >= end || !isLatin(p, num(p) && num(p) === num(ps[i - 1]))).join('\n\n');
}
