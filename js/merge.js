// Merging when the same record changed on two devices before they synced (e.g. both offline).
// Instead of the newer copy replacing the older one, the two are combined where that makes sense:
//   chapter pages: every stroke, text box and sticky note from both (same item on both: this device's copy)
//   _notebooks: every notebook from both     _marks: every bookmark, ribbon (newest position) and color name
//   _tags: every tag on every verse from both
// Anything else (reading plans, sermons...) keeps the newer copy, as before.
// Trade-off: something deleted on one device while the other changed the same page comes back once.

const strokeKey = s => [s.t, s.c, s.w, ...(s.p || []).slice(0, 6), (s.p || []).length].join(',');
const textKey = t => [Math.round(t.x), Math.round(t.y)].join(',');
const union = (mine, theirs, key, pick = (a) => a) => {
  const out = new Map();
  for (const x of theirs || []) out.set(key(x), x);
  for (const x of mine || []) { const k = key(x); out.set(k, out.has(k) ? pick(x, out.get(k)) : x); }
  return [...out.values()];
};

export function mergeRecords(key, mine, theirs) {
  if (mine === undefined || mine === null) return theirs;      // deleted here, changed there: keep theirs
  if (theirs === undefined || theirs === null) return mine;
  if (Array.isArray(mine.strokes) || Array.isArray(theirs.strokes)) {   // a chapter page
    return {
      ...theirs, ...mine, updated: Math.max(mine.updated || 0, theirs.updated || 0),
      strokes: union(mine.strokes, theirs.strokes, strokeKey),
      texts: union(mine.texts, theirs.texts, textKey),
      notes: union(mine.notes, theirs.notes, n => n.id),
      ...((mine.imgs || theirs.imgs) ? { imgs: union(mine.imgs, theirs.imgs, i => i.id) } : {}),
      ...((mine.extra || theirs.extra) ? { extra: Math.max(mine.extra || 0, theirs.extra || 0) } : {}),
    };
  }
  if (key === '_notebooks' && Array.isArray(mine) && Array.isArray(theirs)) return union(mine, theirs, n => n.id);
  if (key === '_marks') {
    return {
      bookmarks: union(mine.bookmarks, theirs.bookmarks, m => `${m.b}.${m.c}.${m.v}`),
      ribbons: union(mine.ribbons, theirs.ribbons, r => r.name, (a, b) => (a.at || 0) >= (b.at || 0) ? a : b),
      colors: { ...(theirs.colors || {}), ...(mine.colors || {}) },
      ...((mine.palette || theirs.palette) ? { palette: ((mine.palette && mine.palette.at) || 0) >= ((theirs.palette && theirs.palette.at) || 0) ? mine.palette || theirs.palette : theirs.palette } : {}),   // newest palette wins
      ...((mine.commFavs || theirs.commFavs) ? { commFavs: ((mine.commFavs && mine.commFavs.at) || 0) >= ((theirs.commFavs && theirs.commFavs.at) || 0) ? mine.commFavs || theirs.commFavs : theirs.commFavs } : {}),   // newest favorite commentaries too
      ...((mine.trHide || theirs.trHide) ? { trHide: ((mine.trHide && mine.trHide.at) || 0) >= ((theirs.trHide && theirs.trHide.at) || 0) ? mine.trHide || theirs.trHide : theirs.trHide } : {}),   // and the newest hidden translations
    };
  }
  if (key === '_tags') {                                          // verse tags: union per verse
    const out = { ...theirs };
    for (const [k, v] of Object.entries(mine)) out[k] = [...new Set([...(theirs[k] || []), ...v])].sort();
    return out;
  }
  return null;                                                    // no merge rule: newest wins
}
