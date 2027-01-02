// Bookmarks (saved verses, with an optional name), ribbons (named reading places you move along) and
// color categories (names you give your ink colors, e.g. yellow = promises).
// Stored in IndexedDB under "_marks", so backups include them.
import { emit, setPalette } from './core.js';
import { getMeta, putMeta } from './store.js';

export const RIBBON_COLORS = ['#c0392b', '#1e6fd9', '#2e8b57', '#8e44ad', '#d4a017'];
export const BOOKMARK_COLOR = '#8a5a2b';
// bookmark {b, c, v, name, at}; ribbon {name, color, b, c, v, at}; colors {'#ffe15a': 'Promises', ...} (your color categories);
// commFavs {ids: [commentary ids], at} = favorite commentaries (commentary.js);
// trHide {ids: [translation ids], at} = translations hidden from the lists (showbibles.js);
// palette {pen: [hex], hl: [hex], at} = your own pen/highlighter colors (null = the defaults in core.js)
export const marks = { bookmarks: [], ribbons: [], colors: {}, palette: null, commFavs: null, trHide: null };

export async function loadMarks() {
  const m = await getMeta('_marks');
  if (m) { marks.bookmarks = m.bookmarks || []; marks.ribbons = m.ribbons || []; marks.colors = m.colors || {}; marks.palette = m.palette || null; marks.commFavs = m.commFavs || null; marks.trHide = m.trHide || null; }
  setPalette(marks.palette);
  emit('marks');
}
export function saveMarks() {
  putMeta('_marks', { bookmarks: marks.bookmarks, ribbons: marks.ribbons, colors: marks.colors, ...(marks.palette ? { palette: marks.palette } : {}), ...(marks.commFavs ? { commFavs: marks.commFavs } : {}), ...(marks.trHide ? { trHide: marks.trHide } : {}) });
  setPalette(marks.palette);
  emit('marks');
}
// Other modules add markers here (sermons.js), so page.js doesn't import them: fn(b, c) -> [{v, label, ...}].
export const markSources = [];
// Tabs to show on a chapter page.
export function marksIn(b, c) {
  const out = [];
  for (const f of markSources) out.push(...f(b, c));
  for (const m of marks.bookmarks) if (m.b === b && m.c === c) out.push({ v: m.v, color: BOOKMARK_COLOR, mark: m, label: 'Bookmark' + (m.name ? ': ' + m.name : '') });
  for (const r of marks.ribbons) if (r.b === b && r.c === c) out.push({ v: r.v, color: r.color, ribbon: true, mark: r, label: 'Ribbon: ' + r.name });
  return out;
}
