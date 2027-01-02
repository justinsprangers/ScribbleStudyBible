// Calvin comments on a few verses at a time ("Ephesians 2:4-7": the verses, then "4. But God, who is rich in mercy.
// Now follows..."), and Luther's sermons go through a passage the same way ("V.13. ..."). splitNote() takes such a note
// apart by verse, at display time; the data files aren't changed. Nothing is dropped: what belongs to no single verse is
// `whole`. Other commentaries on passages (Henry, Keil & Delitzsch, Burkitt, the Catena) run on without marking where a
// verse starts, so they can't be split. No imports: test.html checks it.
export const SPLITS = { 'john-calvin': 'calvin', luther: 'luther' };

const NAME = '(?:[1-3] )?[A-Z][a-z]+(?: of [A-Z][a-z]+)?';
const HEAD = new RegExp(`^\\s*(${NAME})(?: (\\d+))?(?:[ :]([\\d,;: –-]+))?\\s*\\.?\\s*$`);
const REF = new RegExp(`^\\s*(${NAME}) (\\d+):\\s?(\\d+)(?:\\s?[-–,]\\s?\\d+)*(?:; ${NAME} \\d+:\\d+)*\\s?[.,:;]*\\s*(?=\\S)`);
const NUM = /^\s*(?:m )?(\d{1,3})(?:\s?[-–,]\s?(\d{1,3}))?\s?[.,:;]*\s*(?=[^\d\s])/;
const SMALL = new Set('the and that for with not but his him her our you your they them their who which shall will have hath are was were unto from this all when then also into out upon'.split(' '));
const words = s => (s.replace(/\[\d+\]/g, '').toLowerCase().match(/[a-z]{3,}/g) || []).filter(w => !SMALL.has(w));
// How much of the start of a comment repeats the verse (0-1).
function like(comment, verse) {
  const a = words(comment.slice(0, 90)).slice(0, 4), b = new Set(words(verse));
  return a.length ? a.filter(w => b.has(w)).length / a.length : 0;
}
// "1. Jehovah is my shepherd... 2. He maketh me..." -> [[1, text], [2, text]]
function verses(p) {
  const m = NUM.exec(p); if (!m) return [];
  const out = [[+m[1], p.slice(m[0].length)]];
  for (;;) {
    const last = out[out.length - 1], x = new RegExp(`\\s(?:m )?${last[0] + 1}\\.\\s+(?=\\S)`).exec(last[1]);
    if (!x) return out;
    out.push([last[0] + 1, last[1].slice(x.index + x[0].length)]);
    last[1] = last[1].slice(0, x.index);
  }
}
// The verses a heading covers: "Ephesians 2:4-7" -> [4, 7] ("20-Dec" is a damaged "12-20": ignored).
function range(h) {
  const m = HEAD.exec(h), one = m && !m[3], t = m ? (one ? '' : m[3]) : '', n = (t.match(/\d+/g) || []).map(Number);
  return n.length ? [Math.min(...n), Math.max(...n)] : [1, 999];
}

// text: one note; lo-hi: the verses it runs over (hi 999 = to the end of the chapter); book: as Calvin's headings name it.
// -> null when there's nothing to split, or { lo, hi, whole, quote: [[v, text]], parts: [{ v, end, ref, quote, text, notes }], notes }
//    (in the order he wrote them; ref "Mark 9:49" = a comment on another book's
//    parallel verse; its v is the verse here with the same words, or 0)
export function splitNote(kind, text, lo, hi, book) {
  const all = text.split(kind === 'luther' ? /\n+/ : /\n\n+/), f = all.findIndex(p => /^\s*Footnotes:?\s*$/.test(p));
  const ps = f < 0 ? all : all.slice(0, f), foot = f < 0 ? [] : all.slice(f + 1);
  const out = kind === 'luther' ? luther(ps, lo, hi) : calvin(ps, lo, hi, book);
  if (!out) return null;
  // one own verse, nothing else: only worth it if the note covers more than that verse
  const own = [...new Set(out.parts.filter(p => p.v && !p.ref).map(p => p.v))].sort((a, b) => a - b);
  if (hi === 999 && out.hi >= lo) hi = out.hi;
  if (!(own.length || out.parts.some(p => p.v)) || (own.length === 1 && hi === lo && !out.whole.length)) return null;
  const mixed = out.parts.some(p => p.ref);
  for (const p of out.parts) if (p.v) {
    const next = own.find(v => v > p.v);
    p.end = Math.max(p.end || p.v, mixed ? p.v : next ? next - 1 : hi);         // verses he passes over stay with the one before
  }
  // The verses' text goes with their comments; the rest stays with the whole passage.
  for (const p of out.parts) p.quote = [];
  const left = [];
  for (const q of out.quote) { const p = q[2] ? null : out.parts.find(p => p.v && p.v <= q[0] && q[0] <= p.end); (p ? p.quote : left).push(q); }
  const notes = []; let cur = null;
  for (const p of foot) {
    const m = /^\s*(\[\d+\])/.exec(p);
    if (m) cur = out.parts.find(x => x.text.includes(m[1]) || x.quote.some(q => q[1].includes(m[1])));
    (cur ? cur.notes : notes).push(p);
  }
  return { lo, hi, whole: out.whole.join('\n\n'), quote: left, parts: out.parts, notes };
}

function luther(ps, lo, hi) {
  const whole = [], parts = [];
  for (const p of ps) {
    const m = /^\s*V\.\s?(\d{1,3})(?:\s?[-–,]\s?(\d{1,3}))?\.?\s+/.exec(p), v = m && +m[1], last = parts[parts.length - 1];
    if (m && v >= lo && v <= hi && !(last && last.v === v)) parts.push({ v, end: m[2] ? Math.min(+m[2], hi) : 0, text: p.slice(m[0].length), notes: [] });
    else if (last) last.text += '\n\n' + (m ? p.slice(m[0].length) : p);
    else whole.push(p);
  }
  return { whole, parts, quote: [] };
}

function calvin(ps, lo, hi, book) {
  const whole = [], parts = [], quote = [];
  let heads = [], qs = [], mode = 'quote', last = 0, ctx = book, top = 0, cur = null, lastV = 0;
  const qOf = (b, v) => qs.filter(q => q.b === b && q.v === v).map(q => q.t).join(' ');
  const add = (b, v, end, t) => {
    const own = b === book && v >= lo && v <= hi, near = own || b === book ? 0 : sameWords(b, v, t);
    if (cur && cur.b === b && cur.n === v) { cur.text += '\n\n' + t; return; }
    cur = { b, n: v, v: own ? v : near, end: own ? Math.min(end || 0, hi) : 0, ref: '', text: t, notes: [] };
    const h = heads.find(h => h.b === b); if (!own) cur.ref = `${b} ${h && h.c ? h.c + ':' : ''}${v}`;
    parts.push(cur);
  };
  // The verse of this book that says the same as verse v of another one (0 = none does).
  const sameWords = (b, v, t) => {
    const a = new Set(words(qOf(b, v) || t.slice(0, 90))); let best = 0, at = 0;
    for (const q of quote) {
      if (q[2] || q[0] < lo || q[0] > hi) continue;
      const w = new Set(words(q[1])), n = [...w].filter(x => a.has(x)).length, s = n / Math.max(4, Math.min(a.size, w.size));
      if (n >= 2 && s > best) { best = s; at = q[0]; }
    }
    return best >= 0.4 ? at : 0;
  };
  // Which book's verse n a bare number means, in a comparison of several Gospels or books of Moses.
  const which = (n, t) => {
    const c = [...new Set(qs.filter(q => q.v === n).map(q => q.b))];
    if (c.length < 2) return c[0] || ctx;
    const s = c.map(b => [like(t, qOf(b, n)) + (b === ctx ? 0.1 : 0), b]).sort((a, b) => b[0] - a[0]);
    return s[0][1];
  };
  for (const p of ps) {
    const h = HEAD.exec(p), ref = REF.exec(p);
    if (h && (h[2] || h[3])) {
      if (mode === 'comment') { mode = 'quote'; heads = []; qs = []; last = 0; }
      const [a, z] = range(p);
      const dup = heads.findIndex(x => x.b === h[1] && x.c === h[2] && x.a === a && x.z === z);      // the note's title, then the list it starts with
      if (dup >= 0 && !qs.length) { heads.splice(dup, 1); if (heads.length) ctx = heads[0].b; }
      heads.push({ b: h[1], c: h[2], a, z });
      if (h[1] === book && z < 999) top = Math.max(top, z);
      if (heads.length === 1) ctx = h[1];
      last = 0; continue;
    }
    if (mode === 'quote') {
      const vs = verses(p), n = vs.length && vs[0][0];
      // still the verses themselves? Their numbers go up; the comments start over, or start without a number.
      const again = n && qs.some(q => q.v === n && like(p.slice(0, 200), q.t) >= 0.5), other = n && new Set(heads.map(h => h.b)).size > 1 && heads.some(h => h.a <= n && n <= h.z && !qs.some(q => q.b === h.b && q.v === n));
      if (n && !ref && (n > last || (other && !again))) {
        for (const [v, t] of vs) {
          const hs = heads.filter(h => h.a <= v && v <= h.z), fresh = hs.find(h => !qs.some(q => q.b === h.b && q.v === v)), b = (fresh || hs[0] || { b: book }).b;
          qs.push({ b, v, t }); quote.push([v, t, b === book ? '' : b]);
        }
        last = vs[vs.length - 1][0]; continue;
      }
      mode = 'comment';
    }
    if (ref) { ctx = ref[1]; lastV = +ref[3]; if (!heads.some(h => h.b === ref[1])) heads.push({ b: ref[1], c: ref[2], a: 1, z: 0 }); add(ref[1], lastV, 0, p.slice(ref[0].length)); continue; }
    const m = NUM.exec(p), n = m && +m[1];
    if (m) {
      const b = which(n, p.slice(m[0].length)), known = qs.length ? qs.some(q => q.b === b && q.v === n) : n >= lo && n <= hi;
      const hit = known && (like(p.slice(m[0].length), qOf(b, n)) >= 0.25 || !cur || n > lastV || b !== cur.b);
      if (hit) { ctx = b; lastV = n; add(b, n, m[2] ? +m[2] : 0, p.slice(m[0].length)); continue; }
    }
    if (cur) cur.text += '\n\n' + p; else whole.push(p);
  }
  // "God formerly, etc." before "2. Whom he has appointed" is about verse 1, though he doesn't number it.
  const own = parts.filter(p => p.v && !p.ref), first = own.length ? Math.min(...own.map(p => p.v)) : 0;
  if (first > lo && whole.length && !parts.some(p => p.ref)) {
    const q = quote.filter(q => !q[2] && q[0] < first), lead = /^[^.]{3,70}?(?=,? etc\.|\.)/.exec(whole[0]), v = q.find(q => like(whole[0], q[1]) >= 0.5 || (lead && like(lead[0], q[1]) >= 0.5));
    if (v) { parts.unshift({ v: lo, end: first - 1, ref: '', text: whole.join('\n\n'), notes: [] }); whole.length = 0; }
  }
  return { whole, parts, quote, hi: top };
}
