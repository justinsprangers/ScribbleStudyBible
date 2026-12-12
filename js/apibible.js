// Copyrighted translations fetched live, one chapter at a time: API.Bible (NIV, NASB 1995, CSB, and any you
// add with your own key) and Crossway's ESV API. Everyone gets the NIV/NASB/CSB/ESV through the app's key
// server (worker/worker.js, address in SHARED below), which holds the keys and whose limits everyone shares.
// Bring your own key (Settings): your own API.Bible key (ib.key) and/or ESV key (ib.esvKey) are used first,
// straight from the browser (both APIs allow it), with the shared server as the fallback if yours fails.
// Never stored or cached (API.Bible's terms): translations.js keeps only the chapters on screen, in memory.
// Every fetch reports the view to FUMS, and wherever the text shows we show its copyright line and an
// api.bible link.
import { $, chapKey, toast } from './core.js';

// The key server (Cloudflare Worker). Empty = not set up yet: then only your own API.Bible key works.
export const SHARED = 'https://scribble-bible.justinsprangers.workers.dev';

const API_BASES = ['https://rest.api.bible/v1', 'https://api.scripture.api.bible/v1'];
const KEYS = { apiKey: 'ib.key', esvKey: 'ib.esvKey' };
for (const [id, k] of Object.entries(KEYS)) {
  const el = $('#' + id); if (!el) continue;
  el.value = localStorage.getItem(k) || '';
  el.onchange = () => { const v = el.value.trim(); v ? localStorage.setItem(k, v) : localStorage.removeItem(k); showUsage(); $('#keyCheck') && ($('#keyCheck').textContent = ''); };
}
// "Check my keys": status codes only (never reads or shows text).
if ($('#keyTest')) $('#keyTest').onclick = async () => {
  const out = $('#keyCheck'), a = localStorage.getItem('ib.key'), e = localStorage.getItem('ib.esvKey'), res = [];
  if (!a && !e) { out.textContent = 'No keys entered. The shared ones are in use.'; return; }
  out.textContent = 'Checking…';
  const say = (name, r) => r.ok ? `${name} key works.` : r.status === 401 || r.status === 403 ? `${name} key was refused (check it was copied whole).` : r.status === 429 ? `${name} key is over its own limit right now.` : `${name}: couldn't check (${r.status || 'offline'}).`;
  const get = (u, h) => fetch(u, { headers: h, cache: 'no-store' }).catch(() => ({ ok: false, status: 0 }));
  if (a) res.push(say('API.Bible', await get(API_BASES[0] + '/bibles?language=eng', { 'api-key': a })));
  // api.esv.org sends refusals without CORS headers, so a bad ESV key looks like a network error here.
  if (e) res.push(await get('https://api.esv.org/v3/passage/text/?q=John+11:35&include-short-copyright=false', { Authorization: 'Token ' + e }).then(r => r.status === 0 && navigator.onLine ? 'ESV key was refused or couldn\'t be reached (check it was copied whole).' : say('ESV', r)));
  out.textContent = res.join(' ');
};

// ---- shared-limit usage. The key server reports X-Usage: used/limit (if its counter is set up): API.Bible
// per calendar month (NIV, NASB, CSB together, for everyone using this app), ESV per day. We keep the last
// numbers seen, warn once at 80% and once at 95% of a period, and show them in Settings.
const PERIOD = { apibible: () => new Date().toISOString().slice(0, 7), esv: () => new Date().toISOString().slice(0, 10) };
const NAMES = { apibible: 'NIV, NASB and CSB', esv: 'ESV' };
const readUsage = kind => { try { const u = JSON.parse(localStorage.getItem('ib.usage.' + kind)); return u && u.period === PERIOD[kind]() ? u : null; } catch (e) { return null; } };
function noteUsage(kind, header) {
  const m = /^(\d+)\/(\d+)$/.exec(header || ''); if (!m) return;
  const used = +m[1], limit = +m[2], period = PERIOD[kind](), old = readUsage(kind) || {};
  const u = { used, limit, period, warned: old.warned || 0 };
  const level = used >= limit * 0.95 ? 95 : used >= limit * 0.8 ? 80 : 0;
  if (level > u.warned) {
    u.warned = level;
    const when = kind === 'esv' ? 'today' : 'this month';
    toast(`The shared ${NAMES[kind]} have used ${used.toLocaleString()} of ${limit.toLocaleString()} requests ${when}. ` +
      (kind === 'esv' ? 'It resets tomorrow.' : 'It resets next month; a free API.Bible key of your own (Settings ⚙) avoids the limit.'));
  }
  localStorage.setItem('ib.usage.' + kind, JSON.stringify(u));
  showUsage();
}
function showUsage() {
  const el = $('#usageLine'); if (!el) return;
  const own = { apibible: !!localStorage.getItem('ib.key'), esv: !!localStorage.getItem('ib.esvKey') };
  const line = kind => { const u = readUsage(kind); return own[kind] ? `${NAMES[kind]}: using your own key` : u ? `${NAMES[kind]}: ${u.used.toLocaleString()} of ${u.limit.toLocaleString()} ${kind === 'esv' ? 'today' : 'this month'}` : ''; };
  const txt = [line('apibible'), line('esv')].filter(Boolean).join(' · ');
  el.hidden = !txt; el.textContent = txt ? 'Shared requests used (everyone using the app): ' + txt + '.' : '';
}
// Fresh numbers each time Settings opens (asking costs nothing against the limits).
export async function refreshUsage() {
  showUsage();
  if (!SHARED || !navigator.onLine) return;
  try {
    const j = await (await fetch(`${SHARED}/usage`, { cache: 'no-store' })).json();
    if (!j.counting) return;
    noteUsage('apibible', `${j.apibible}/${j.apibibleLimit}`);
    noteUsage('esv', `${j.esv}/${j.esvLimit}`);
  } catch (e) {}
}
new MutationObserver(() => { if (!$('#menu').hidden) refreshUsage(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });

let fumsLoaded;
function fumsTrack(token) {
  if (!token) return;
  fumsLoaded ||= new Promise(res => {
    const s = document.createElement('script');
    s.src = 'https://pkg.api.bible/fumsV3.min.js'; s.onload = res; s.onerror = res;
    document.head.append(s);
  });
  fumsLoaded.then(() => { try { window.fums && window.fums('trackView', token); } catch (e) {} });
}

// -> { verses: {1: 'text', ...}, copyright }. Throws an Error with a message to show.
export async function fetchApiBible(id, b, c, name = 'this translation') {
  const key = localStorage.getItem('ib.key');
  if (!key && !SHARED) throw new Error(`Add your API.Bible key in Settings (⚙) to show the ${name}.`);
  if (!navigator.onLine) throw new Error(`Offline. The ${name} needs an internet connection.`);
  const path = `/bibles/${encodeURIComponent(id)}/chapters/${chapKey(b, c)}?content-type=text&include-notes=false&include-titles=false&include-verse-numbers=true`;
  // Your own key first (if any), then the shared key server: so a wrong or expired key of your own
  // doesn't block the NIV/NASB/CSB that everyone gets.
  const shared = SHARED ? [[`${SHARED}/apibible/${encodeURIComponent(id)}/${chapKey(b, c)}`, {}, true]] : [];
  const tries = [...(key ? API_BASES.map(base => [base + path, { 'api-key': key }, false]) : []), ...shared];
  let err = '', keyRefused = false;
  for (const [url, headers, viaShared] of tries) {
    if (!viaShared && keyRefused) continue;
    try {
      const r = await fetch(url, { headers, cache: 'no-store' });
      if (viaShared) noteUsage('apibible', r.headers.get('X-Usage'));
      if (viaShared && r.status === 429) { err = 'limit'; continue; }
      if (!r.ok) { err = `${r.status} ${r.statusText}`.trim(); if (!viaShared && (r.status === 401 || r.status === 403)) keyRefused = true; continue; }
      const j = await r.json(), d = j.data || {};
      fumsTrack(j.meta && j.meta.fumsToken);
      const verses = {};
      const parts = (d.content || '').split(/\[(\d+)\]/);
      for (let i = 1; i < parts.length; i += 2) verses[+parts[i]] = parts[i + 1].replace(/\s+/g, ' ').trim();
      return { verses, copyright: d.copyright || name };
    } catch (e) { err = e.message; }
  }
  if (err === 'limit') throw new Error(`The shared ${name} limit for this month has been reached (it's shared by everyone using the app). It resets next month, or add a free API.Bible key of your own in Settings (⚙).`);
  throw new Error(key && keyRefused ? `Couldn't load the ${name}: API.Bible refused the key in Settings (⚙). Clear it (the NIV, NASB and CSB don't need one) or check that your API.Bible plan includes this Bible.`
    : `Couldn't load the ${name} (${err}). Try again in a minute.`);
}

// ESV (Crossway): your own key straight to api.esv.org (same request as worker.js), else the key server.
// -> { verses: {1: 'text', ...} }
const ESV_BOOKS = {
  GEN: 'Genesis', EXO: 'Exodus', LEV: 'Leviticus', NUM: 'Numbers', DEU: 'Deuteronomy', JOS: 'Joshua', JDG: 'Judges', RUT: 'Ruth',
  '1SA': '1 Samuel', '2SA': '2 Samuel', '1KI': '1 Kings', '2KI': '2 Kings', '1CH': '1 Chronicles', '2CH': '2 Chronicles', EZR: 'Ezra',
  NEH: 'Nehemiah', EST: 'Esther', JOB: 'Job', PSA: 'Psalm', PRO: 'Proverbs', ECC: 'Ecclesiastes', SNG: 'Song of Solomon', ISA: 'Isaiah',
  JER: 'Jeremiah', LAM: 'Lamentations', EZK: 'Ezekiel', DAN: 'Daniel', HOS: 'Hosea', JOL: 'Joel', AMO: 'Amos', OBA: 'Obadiah',
  JON: 'Jonah', MIC: 'Micah', NAM: 'Nahum', HAB: 'Habakkuk', ZEP: 'Zephaniah', HAG: 'Haggai', ZEC: 'Zechariah', MAL: 'Malachi',
  MAT: 'Matthew', MRK: 'Mark', LUK: 'Luke', JHN: 'John', ACT: 'Acts', ROM: 'Romans', '1CO': '1 Corinthians', '2CO': '2 Corinthians',
  GAL: 'Galatians', EPH: 'Ephesians', PHP: 'Philippians', COL: 'Colossians', '1TH': '1 Thessalonians', '2TH': '2 Thessalonians',
  '1TI': '1 Timothy', '2TI': '2 Timothy', TIT: 'Titus', PHM: 'Philemon', HEB: 'Hebrews', JAS: 'James', '1PE': '1 Peter', '2PE': '2 Peter',
  '1JN': '1 John', '2JN': '2 John', '3JN': '3 John', JUD: 'Jude', REV: 'Revelation',
};
async function esvOwn(b, c, key) {
  const [code, ch] = chapKey(b, c).split('.'), book = ESV_BOOKS[code];
  if (!book) return null;
  const q = new URLSearchParams({
    q: `${book} ${ch}`, 'include-passage-references': 'false', 'include-verse-numbers': 'true', 'include-first-verse-numbers': 'true',
    'include-footnotes': 'false', 'include-headings': 'false', 'include-short-copyright': 'false',
    'include-passage-horizontal-lines': 'false', 'include-heading-horizontal-lines': 'false', 'indent-paragraphs': '0', 'indent-poetry': 'false',
  });
  try {
    const r = await fetch('https://api.esv.org/v3/passage/text/?' + q, { headers: { Authorization: 'Token ' + key }, cache: 'no-store' });
    if (!r.ok) return null;                                   // refused or over its limit: fall back to the shared key
    return ((await r.json()).passages || []).join('\n');
  } catch (e) { return null; }
}
const esvVerses = text => { const verses = {}, parts = (text || '').split(/\[(\d+)\]/); for (let i = 1; i < parts.length; i += 2) verses[+parts[i]] = parts[i + 1].replace(/\s+/g, ' ').trim(); return verses; };
export async function fetchEsv(b, c) {
  if (!navigator.onLine) throw new Error('Offline. The ESV needs an internet connection.');
  const own = localStorage.getItem('ib.esvKey');
  if (own) { const t = await esvOwn(b, c, own); if (t != null) return { verses: esvVerses(t) }; }
  if (!SHARED) throw new Error(own ? 'Your ESV key was refused (Settings ⚙ → Check my keys).' : 'The ESV isn\'t set up in this copy of the app yet.');
  const r = await fetch(`${SHARED}/esv/${chapKey(b, c)}`, { cache: 'no-store' });
  noteUsage('esv', r.headers.get('X-Usage'));
  if (r.status === 429) throw new Error('Today\'s shared ESV limit has been reached. It resets tomorrow, or add a free ESV key of your own in Settings (⚙).');
  if (!r.ok) throw new Error(`Couldn't load the ESV (${r.status}). Try again in a minute.`);
  return { verses: esvVerses((await r.json()).text) };
}
// ---- YouVersion Platform (free, non-commercial), through the key server only (YVP_KEY there).
// Chapters come as HTML: <span class="yv-v" v="N"> starts verse N, .yv-vlbl is its number, .wj words of
// Jesus, .it supplied words, .nd/.sc small caps (LORD), .rq an inline cross-reference (dropped), .d a psalm
// title (before verse 1, dropped). We keep only wj/it/sc as markup; everything else becomes plain text.
// -> { verses: {v: html}, copyright }
const yvCopy = new Map();
const yvCopyright = id => {
  if (!yvCopy.has(id)) yvCopy.set(id, fetch(`${SHARED}/yv/${id}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(j => (j.copyright || j.promotional_content || '').trim()).catch(() => { yvCopy.delete(id); return ''; }));
  return yvCopy.get(id);
};
const escT = s => s.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
export function parseYv(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), verses = {};
  let v = 0;
  const add = s => { if (v) verses[v] = (verses[v] || '') + s; };
  const walk = node => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { add(escT(n.textContent)); continue; }
      if (n.nodeType !== 1) continue;
      const cls = n.getAttribute('class') || '';
      if (cls === 'yv-v') { v = +n.getAttribute('v') || v; continue; }
      if (['yv-vlbl', 'rq', 'd', 'yv-n', 'note', 'f', 'x'].includes(cls)) continue;
      if (n.tagName === 'DIV') { add(' '); walk(n); add(' '); continue; }
      const wrap = cls === 'wj' ? ['<span class="wj">', '</span>'] : cls === 'it' ? ['<i>', '</i>'] : cls === 'nd' || cls === 'sc' ? ['<span class="sc">', '</span>'] : null;
      if (wrap) { add(wrap[0]); walk(n); add(wrap[1]); } else walk(n);
    }
  };
  walk(doc.body);
  for (const k of Object.keys(verses)) verses[k] = verses[k].replace(/\s+/g, ' ').replace(/ (<\/(?:span|i)>)/g, '$1 ').trim();
  return verses;
}
export async function fetchYv(id, b, c, name = 'this translation') {
  if (!SHARED) throw new Error(`The ${name} isn't set up in this copy of the app yet.`);
  if (!navigator.onLine) throw new Error(`Offline. The ${name} needs an internet connection.`);
  let r;
  try { r = await fetch(`${SHARED}/yv/${id}/${chapKey(b, c)}`, { cache: 'no-store' }); }
  catch (e) { throw new Error(`Couldn't load the ${name} (the shared limit may be reached; try again later).`); }
  if (r.status === 429) throw new Error(`The shared ${name} limit has been reached for now. Try again later.`);
  if (!r.ok) throw new Error(`Couldn't load the ${name} (${r.status}). Try again in a minute.`);
  const [j, copyright] = await Promise.all([r.json(), yvCopyright(id)]);
  return { verses: parseYv(j.content || ''), copyright: copyright || name, html: true };
}

// Credit lines the publishers require under their text.
export const ESV_NOTICE = 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.';
export const viaHtml = src => src === 'esv'
  ? 'Text from <a href="https://www.esv.org" target="_blank" rel="noopener">esv.org</a>.'
  : src === 'yv' ? 'Text via <a href="https://www.youversion.com" target="_blank" rel="noopener">YouVersion</a>.'
  : 'Text via <a href="https://api.bible" target="_blank" rel="noopener">api.bible</a>.';
