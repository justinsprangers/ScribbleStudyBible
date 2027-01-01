// Translations, wherever their text comes from:
//   builtin   the BSB in bible.js (headings, paragraphs, red letter)
//   local     public-domain texts built into texts/<id>/<BOOK>.json by build_texts.py
//   apibible  copyrighted texts fetched live from API.Bible with your key (and any you add in the
//             menu). Only the chapters on screen are held, in memory; the NIV, CSB and NKJV can be downloaded (offline.js).
//   yv        copyrighted texts fetched live from the YouVersion Platform through the key server (yvId).
//             NIV and NASB come from here first, with API.Bible (bibleId) as the fallback. A downloaded
//             NIV (API.Bible's text, offline.js) comes before both.
// To add another kind of source later, add a `src` and a branch in chapterVerses(), and list it in LIVE_SRC.
import { B, NT_START, on, emit } from './core.js';
import { fetchApiBible, savedApiBible, canApiBible, fetchEsv, fetchYv, ESV_NOTICE } from './apibible.js';
import { OFFLINE } from './offline.js';
import { marks } from './marks.js';

export const NET_NOTICE = 'Scripture quoted from the <a href="https://netbible.org" target="_blank" rel="noopener">NET</a> Bible® https://netbible.com copyright ©1996, 2019 used with permission from Biblical Studies Press, L.L.C. All rights reserved.';
const BASE = [
  { id: 'bsb', name: 'BSB', full: 'Berean Standard Bible', src: 'builtin' },
  { id: 'blb', name: 'BLB', full: 'Berean Literal Bible', src: 'local' },
  { id: 'kjv', name: 'KJV', full: 'King James Version', src: 'local' },
  { id: 'web', name: 'WEB', full: 'World English Bible', src: 'local' },
  { id: 'ylt', name: 'YLT', full: "Young's Literal Translation", src: 'local' },
  // NET Bible: Scripture text only (no notes), offline under its free non-commercial terms (netbible.com/copyright):
  // the notice below must show with the text, "NET" linked to netbible.org. If Scribble ever charges or takes
  // donations, this needs a license (HarperCollins Christian Publishing) or must go.
  { id: 'net', name: 'NET', full: 'NET Bible®', src: 'local', notice: NET_NOTICE },
  // Original languages (build_original.py): one folder per testament, in BSB verse numbering.
  { id: 'heb', name: 'Hebrew/Greek', full: 'Original languages: Hebrew OT (Westminster Leningrad Codex) + Greek NT (Statistical Restoration)', src: 'local', dir: b => b < NT_START ? 'heb' : 'grknt', rtl: b => b < NT_START, lang: b => b < NT_START ? 'he' : 'grc' },
  { id: 'lxx', name: 'LXX/Greek', full: 'Greek Bible: Septuagint OT (Brenton\'s Greek text) + Greek NT (Statistical Restoration)', src: 'local', dir: b => b < NT_START ? 'lxx' : 'grknt', lang: () => 'grc' },
  { id: 'niv', name: 'NIV', full: 'New International Version', src: 'yv', yvId: 111, bibleId: () => OFFLINE.niv.bibleId },
  { id: 'esv', name: 'ESV', full: 'English Standard Version', src: 'esv' },
  { id: 'nasb', name: 'NASB', full: 'New American Standard Bible 1995', src: 'yv', yvId: 100, bibleId: () => 'b8ee27bcd1cae43a-01' },
  { id: 'nasb20', name: 'NASB 2020', full: 'New American Standard Bible 2020', src: 'yv', yvId: 2692 },
  { id: 'amp', name: 'AMP', full: 'Amplified Bible', src: 'yv', yvId: 1588 },
  { id: 'nirv', name: 'NIrV', full: "New International Reader's Version", src: 'yv', yvId: 110 },
  { id: 'nivuk', name: 'NIV UK', full: 'New International Version (Anglicized)', src: 'yv', yvId: 113 },
  { id: 'lsv', name: 'LSV', full: 'Literal Standard Version', src: 'yv', yvId: 2660 },
  { id: 'gnv', name: 'Geneva', full: 'Geneva Bible (1599)', src: 'yv', yvId: 2163 },
  { id: 'csb', name: 'CSB', full: 'Christian Standard Bible', src: 'apibible', bibleId: () => OFFLINE.csb.bibleId },
  { id: 'nlt', name: 'NLT', full: 'New Living Translation (needs your own API.Bible key)', src: 'apibible', ownKey: true, bibleId: () => 'd6e14a625393b4da-01' },
  { id: 'nkjv', name: 'NKJV', full: 'New King James Version', src: 'apibible', bibleId: () => OFFLINE.nkjv.bibleId },
];
// Extra API.Bible translations you add in the menu: [{id, name, bibleId}] in localStorage.
const extra = () => { try { return JSON.parse(localStorage.getItem('ib.apiTrs') || '[]'); } catch (e) { return []; } };
export function translations() {
  return [...BASE, ...extra().filter(t => !BASE.some(x => x.id === t.id)).map(t => ({ id: t.id, name: t.name, full: `${t.name} (API.Bible)`, src: 'apibible', bibleId: () => t.bibleId }))];
}
// The ones to offer in a list: without those hidden in Settings (showbibles.js), except any in `keep` (in use there).
export const isHidden = id => id !== 'bsb' && !!marks.trHide && marks.trHide.ids.includes(id);
export const shownTranslations = (...keep) => translations().filter(t => !isHidden(t.id) || keep.includes(t.id));
export const trById = id => translations().find(t => t.id === id) || BASE[0];
export const LIVE_SRC = ['apibible', 'esv', 'yv'];
export const isLive = id => LIVE_SRC.includes(trById(id).src);
export function addApiTranslation(name, bibleId) {
  const list = extra(), id = name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'tr' + list.length;
  if (translations().some(t => t.id === id)) return null;
  list.push({ id, name: name.toUpperCase(), bibleId }); localStorage.setItem('ib.apiTrs', JSON.stringify(list));
  emit('translations');
  return id;
}
export function removeApiTranslation(id) {
  localStorage.setItem('ib.apiTrs', JSON.stringify(extra().filter(t => t.id !== id)));
  emit('translations');
}

// ---- local files (one per book, kept in memory once loaded)
const books = new Map();
export function loadBook(kind, b) {
  const key = kind + '.' + b;
  if (!books.has(key)) books.set(key, fetch(`texts/${kind}/${B[b].code}.json`).then(r => {
    if (!r.ok) throw new Error(r.status); return r.json();
  }).catch(e => { books.delete(key); throw e; }));
  return books.get(key);
}

// ---- BSB verse html (keeps red letter), split from bible.js blocks
const bsbCache = new Map();
export function bsbHtml(b, c) {
  const k = b + '.' + c;
  if (bsbCache.has(k)) return bsbCache.get(k);
  const out = {}, tmp = document.createElement('div');
  let v = 0, open = false;
  for (const [kind, h] of B[b].ch[c]) {
    if (kind === 'h') continue;
    for (const part of h.split(/(<sup data-v="\d+">\d+<\/sup>)/)) {
      const m = part.match(/^<sup data-v="(\d+)">/);
      if (m) { v = +m[1]; continue; }
      if (!v) continue;
      // a red-letter span can run across verse numbers: reopen/close it per piece
      const piece = (open ? '<span class="wj">' : '') + part;
      const opens = (part.match(/<span class="wj">/g) || []).length, closes = (part.match(/<\/span>/g) || []).length;
      open = open ? closes <= opens : opens > closes;
      tmp.innerHTML = piece;
      out[v] = ((out[v] || '') + ' ' + tmp.innerHTML).trim();
    }
  }
  bsbCache.set(k, out);
  return out;
}

// ---- live chapters (memory only, a handful at a time; cleared when you change notebooks)
const live = new Map();
on('notebook', () => live.clear());

const escHtml = s => s.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
// -> { verses: {v: html}, copyright?: string }.  Throws an Error with a message to show.
export async function chapterVerses(id, b, c) {
  const t = trById(id);
  if (t.src === 'builtin') return { verses: bsbHtml(b, c) };
  if (t.src === 'local') {
    const arr = (await loadBook(t.dir ? t.dir(b) : t.id, b))[c] || [], verses = {};
    arr.forEach((h, i) => { if (h) verses[i + 1] = h; });
    return { verses, notice: t.notice };   // notice: html a license requires shown with the text (NET)
  }
  const key = `${id}.${b}.${c}`;
  if (!live.has(key)) {
    const api = () => fetchApiBible(t.bibleId(), b, c, t.name).then(r => ({ ...r, src: 'apibible' }));
    const yv = () => fetchYv(t.yvId, b, c, t.name).then(r => ({ ...r, src: 'yv' })).catch(e => { if (t.bibleId && canApiBible(t.bibleId())) return api(); throw e; });   // YouVersion, else API.Bible
    const get = t.src === 'esv' ? fetchEsv(b, c).then(r => ({ ...r, copyright: ESV_NOTICE, src: 'esv' }))
      : t.src === 'yv' ? (t.bibleId ? savedApiBible(t.bibleId(), b, c, t.name) : Promise.resolve(null)).then(r => r ? { ...r, src: 'apibible' } : yv())
      : api();
    live.set(key, get.then(r => {
      const verses = {};
      for (const [v, s] of Object.entries(r.verses)) verses[v] = r.html ? s : escHtml(s);   // YouVersion comes as cleaned HTML
      return { verses, notes: r.notes || {}, copyright: r.copyright, src: r.src, saved: r.saved };
    }).catch(e => { live.delete(key); throw e; }));
    while (live.size > 8) live.delete(live.keys().next().value);
  }
  return live.get(key);
}

// Original-language texts: their language (for fonts) and direction (Hebrew reads right to left).
export const isRtl = (id, b) => { const t = trById(id); return !!(t.rtl && t.rtl(b)); };
export const langOf = (id, b) => { const t = trById(id); return t.lang ? t.lang(b) : 'en'; };
// Attributes to put on an element holding this text.
export const textAttrs = (id, b) => `lang="${langOf(id, b)}"${isRtl(id, b) ? ' dir="rtl"' : ''}`;
