// Matching English words loosely: small words to ignore, word endings, and finding a word in another translation.
// Used by search.js and words.js; no page needed, so test.html can check it.
import { esc } from './core.js';

export const toks = s => (s.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) || []);

export const MINOR = new Set(('i you he she it we they me him her us them my your his its our their mine yours thee thou thy thine ye ' +
  'on at in of the a an to and or but for with by from into onto upon unto will shall would should be is are was were been am ' +
  'that this these those which who whom what so as not no all up out down').split(' '));
export const stem = w => { w = w.replace(/'s$/, ''); for (const s of ['eth', 'est', 'ing', 'ed', 'es', 's']) if (w.length - s.length >= 3 && w.endsWith(s)) { w = w.slice(0, -s.length); break; } return w.length > 4 && w.endsWith('e') ? w.slice(0, -1) : w; };

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The word in another translation: the BSB's own wording if it's there, else the same word with another ending (love, loved).
export function markLike(text, eng) {
  const ws = toks(eng || '').filter(w => !MINOR.has(w)), t = text.replace(/[’‘]/g, "'");
  if (!ws.length) return esc(text);
  let m = new RegExp('\\b' + reEsc(eng.replace(/[’‘]/g, "'")) + '\\b', 'i').exec(t);
  for (const w of m ? [] : ws) if (stem(w).length > 2 && (m = new RegExp('\\b' + reEsc(stem(w)) + "(?:e|es|ed|d|s|ing|eth|est|ies|y)?\\b", 'i').exec(t))) break;
  return m ? esc(text.slice(0, m.index)) + '<mark>' + esc(text.slice(m.index, m.index + m[0].length)) + '</mark>' + esc(text.slice(m.index + m[0].length)) : esc(text);
}
