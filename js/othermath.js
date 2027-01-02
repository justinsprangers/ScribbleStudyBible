// Other notebooks on the page: the parts that need no page, so test.html can check them (others.js draws).
import { toks, stem } from './wordmatch.js';

export const SCALE = 0.75, STRIP = 22, COL = 400 * SCALE + STRIP + 4;   // an extra margin column: its notes at 3/4 size, with a strip for the badges

// A letter and a color per notebook, e.g. {main: {l: 'B', c: 0}}: the translation's first letter, or if an earlier
// notebook took it, the first free one of the notebook's name, else a number. list: [{id, tr (shown name), name}] in the order they were made, so they stay the same.
export function badges(list) {
  const out = {}, used = new Set();
  list.forEach((n, i) => {
    const l = [...(n.tr.slice(0, 1) + n.name + n.tr).toUpperCase()].find(c => /[\p{L}\p{N}]/u.test(c) && !used.has(c)) || String(i + 1);
    used.add(l); out[n.id] = { l, c: i % 6 };
  });
  return out;
}

// Where a highlighted phrase sits in another translation's verse: [first, last] word, or null when the wording is too
// different to say. words, phrase: arrays of words; hint = the phrase's place in its own verse (picks between repeats).
const norm = w => { const t = toks(w)[0]; return t ? stem(t) : w.toLowerCase(); };
export function placePhrase(words, phrase, hint = 0) {
  const W = words.map(norm), P = phrase.map(norm), n = P.length; if (!n || !W.length) return null;
  let best = null;
  for (let i = 0; i + n <= W.length; i++) if (P.every((p, k) => p === W[i + k]) && (best == null || Math.abs(i - hint) < Math.abs(best - hint))) best = i;
  if (best != null) return [best, best + n - 1];
  if (n < 4) return null;                                   // a few words: only the very same ones
  // Most of the words, in order and close together
  const len = Math.ceil(n * 1.4); let top = null;
  for (let i = 0; i < W.length; i++) {
    const m = inOrder(W.slice(i, i + len), P);
    if (m.length >= n * 0.7 && (!top || m.length > top.k || (m.length === top.k && m[m.length - 1] - m[0] < top.b - top.a))) top = { k: m.length, a: i + m[0], b: i + m[m.length - 1] };
  }
  return top && [top.a, top.b];
}
// Places in A of the longest run of words that A and B share in the same order.
function inOrder(A, B) {
  const L = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  for (let i = 0, j = 0; i < A.length && j < B.length;) if (A[i] === B[j]) { out.push(i); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  return out;
}

// Margin notes of one notebook, one group per verse: {y: the verse's place here, t, b: the notes' top and bottom from the
// verse, s: their top in their own notebook}. Returns where each group goes: beside its verse, or moved down just enough not
// to cover the one before (verses are shorter in some translations). Groups that overlapped in their own notebook stay as written.
export function stack(groups) {
  let end = -Infinity, own = -Infinity;
  return groups.map(g => {
    let y = g.y;
    if (g.s >= own - 2 && y + g.t * SCALE < end) y = end - g.t * SCALE;
    end = Math.max(end, y + g.b * SCALE); own = Math.max(own, g.s + g.b - g.t);
    return y;
  });
}
