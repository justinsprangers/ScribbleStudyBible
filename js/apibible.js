// Copyrighted translations fetched live, one chapter at a time: API.Bible (NIV, CSB, NKJV, and any you
// add with your own key) and Crossway's ESV API. Everyone gets the NIV/CSB/NKJV/ESV through the app's key
// server (worker/worker.js, address in SHARED below), which holds the keys and whose limits everyone shares.
// Bring your own key (Settings): your own API.Bible key (ib.key) and/or ESV key (ib.esvKey) are used first,
// straight from the browser (both APIs allow it), with the shared server as the fallback if yours fails.
// Live text is never stored on the device: translations.js keeps only the chapters on screen, in memory. The NIV, CSB
// and NKJV can be downloaded (offline.js: 30 days at most); a downloaded chapter is used first, online or not. The key
// server also keeps those three for up to 29 days for everyone (worker.js), so they rarely cost a request.
// Every fetch reports the view to FUMS, and wherever the text shows we show its copyright line and an
// api.bible link.
import { $, chapKey, toast } from './core.js';
import { parseYv, parseApi, parseEsv } from './notehtml.js';
import { offlineChapter, offerable, wantsOffline } from './offline.js';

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
// per calendar month (NIV, CSB, NKJV together, for everyone using this app), ESV per day. We keep the last
// numbers seen, warn once at 80% and once at 95% of a period, and show them in Settings.
const PERIOD = { apibible: () => new Date().toISOString().slice(0, 7), esv: () => new Date().toISOString().slice(0, 10) };
const NAMES = { apibible: 'NIV, CSB and NKJV', esv: 'ESV' };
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
if ($('#menu')) new MutationObserver(() => { if (!$('#menu').hidden) refreshUsage(); }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });

// A chapter read from an offline copy is a view too: without a connection its report waits until there is one.
let fumsLoaded;
const waiting = () => { try { return JSON.parse(localStorage.getItem('ib.fumsQ') || '[]'); } catch (e) { return []; } };
function fumsTrack(token) {
  if (!navigator.onLine) { if (token) localStorage.setItem('ib.fumsQ', JSON.stringify([...waiting(), token].slice(-500))); return; }
  const late = waiting();
  if (late.length) { localStorage.removeItem('ib.fumsQ'); for (const t of late) fumsSend(t); }
  if (token) fumsSend(token);
}
addEventListener('online', () => setTimeout(fumsTrack, 2000));
function fumsSend(token) {
  fumsLoaded ||= new Promise(res => {
    const s = document.createElement('script');
    s.src = 'https://pkg.api.bible/fumsV3.min.js'; s.onload = res; s.onerror = res;
    document.head.append(s);
  });
  fumsLoaded.then(() => { try { window.fums && window.fums('trackView', token); } catch (e) {} });
}

// The chapter from this device's offline copy, or null.
export async function savedApiBible(id, b, c, name) {
  const mine = await offlineChapter(id, b, c);
  if (!mine || !mine.data || !mine.data.content) return null;
  fumsTrack(mine.meta && mine.meta.fumsToken);
  return { ...parseApi(mine.data.content), copyright: mine.data.copyright || name, saved: true };
}
// Can this Bible be had from API.Bible here: through the shared plan, or with your own key?
export const canApiBible = id => offerable(id) || !!localStorage.getItem('ib.key');

// -> { verses: {1: 'text', ...}, copyright }. Throws an Error with a message to show.
export async function fetchApiBible(id, b, c, name = 'this translation') {
  const mine = await savedApiBible(id, b, c, name);
  if (mine) return mine;
  const key = localStorage.getItem('ib.key');
  if (!key && !SHARED) throw new Error(`Add your API.Bible key in Settings (⚙) to show the ${name}.`);
  if (!canApiBible(id)) throw new Error(`The ${name} isn't one of the Bibles everyone shares. To read it, add a free API.Bible key of your own that includes it (Settings ⚙ → Bibles & keys).`);
  if (!navigator.onLine) throw new Error(!offerable(id) ? `Offline. The ${name} needs an internet connection.`
    : wantsOffline(name.toLowerCase()) ? `Offline. This chapter of the ${name} isn't saved on this device right now (offline copies last 30 days). Connect to bring it back.`
    : `Offline. To read the ${name} without internet, download it in Settings ⚙ → Bibles & keys next time you're online.`);
  const path = `/bibles/${encodeURIComponent(id)}/chapters/${chapKey(b, c)}?content-type=html&include-notes=true&include-titles=false&include-verse-numbers=true`;
  // Your own key first (if any), then the shared key server: so a wrong or expired key of your own
  // doesn't block the NIV/CSB/NKJV that everyone gets.
  const shared = SHARED && offerable(id) ? [[`${SHARED}/apibible/${encodeURIComponent(id)}/${chapKey(b, c)}?notes=1`, {}, true]] : [];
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
      return { ...parseApi(d.content || ''), copyright: d.copyright || name };
    } catch (e) { err = e.message; }
  }
  if (err === 'limit') throw new Error(`The shared ${name} limit for this month has been reached (it's shared by everyone using the app). It resets next month, or add a free API.Bible key of your own in Settings (⚙).`);
  throw new Error(key && keyRefused ? `Couldn't load the ${name}: API.Bible refused the key in Settings (⚙). Clear it (the NIV, CSB and NKJV don't need one) or check that your API.Bible plan includes this Bible.`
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
    'include-footnotes': 'true', 'include-footnote-body': 'true', 'include-headings': 'false', 'include-short-copyright': 'false',
    'include-passage-horizontal-lines': 'false', 'include-heading-horizontal-lines': 'false', 'indent-paragraphs': '0', 'indent-poetry': 'false',
  });
  try {
    const r = await fetch('https://api.esv.org/v3/passage/text/?' + q, { headers: { Authorization: 'Token ' + key }, cache: 'no-store' });
    if (!r.ok) return null;                                   // refused or over its limit: fall back to the shared key
    return ((await r.json()).passages || []).join('\n');
  } catch (e) { return null; }
}
export async function fetchEsv(b, c) {
  if (!navigator.onLine) throw new Error('Offline. The ESV needs an internet connection.');
  const own = localStorage.getItem('ib.esvKey');
  if (own) { const t = await esvOwn(b, c, own); if (t != null) return parseEsv(t); }
  if (!SHARED) throw new Error(own ? 'Your ESV key was refused (Settings ⚙ → Check my keys).' : 'The ESV isn\'t set up in this copy of the app yet.');
  const r = await fetch(`${SHARED}/esv/${chapKey(b, c)}?notes=1`, { cache: 'no-store' });
  noteUsage('esv', r.headers.get('X-Usage'));
  if (r.status === 429) throw new Error('Today\'s shared ESV limit has been reached. It resets tomorrow, or add a free ESV key of your own in Settings (⚙).');
  if (!r.ok) throw new Error(`Couldn't load the ESV (${r.status}). Try again in a minute.`);
  return parseEsv((await r.json()).text);
}
// ---- YouVersion Platform (free, non-commercial), through the key server only (YVP_KEY there).
// ?notes=1 asks the key server for footnotes too (an older worker.js ignores it: text without notes). Parsing: notehtml.js.
// -> { verses: {v: html}, copyright }
const yvCopy = new Map();
const yvCopyright = id => {
  if (!yvCopy.has(id)) yvCopy.set(id, fetch(`${SHARED}/yv/${id}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).then(j => (j.copyright || j.promotional_content || '').trim()).catch(() => { yvCopy.delete(id); return ''; }));
  return yvCopy.get(id);
};
export async function fetchYv(id, b, c, name = 'this translation') {
  if (!SHARED) throw new Error(`The ${name} isn't set up in this copy of the app yet.`);
  if (!navigator.onLine) throw new Error(`Offline. The ${name} needs an internet connection.`);
  let r;
  try { r = await fetch(`${SHARED}/yv/${id}/${chapKey(b, c)}?notes=1`, { cache: 'no-store' }); }
  catch (e) { throw new Error(`Couldn't load the ${name} (the shared limit may be reached; try again later).`); }
  if (r.status === 429) throw new Error(`The shared ${name} limit has been reached for now. Try again later.`);
  if (!r.ok) throw new Error(`Couldn't load the ${name} (${r.status}). Try again in a minute.`);
  const [j, copyright] = await Promise.all([r.json(), yvCopyright(id)]);
  return { ...parseYv(j.content || ''), copyright: copyright || name, html: true };
}

// After a credit line: whether this text is kept on the device.
export const keptNote = r => r.saved ? 'Saved on this device, renewed every 30 days.' : 'Shown live; not saved.';
// Credit lines the publishers require under their text.
export const ESV_NOTICE = 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.';
export const viaHtml = src => src === 'esv'
  ? 'Text from <a href="https://www.esv.org" target="_blank" rel="noopener">esv.org</a>.'
  : src === 'yv' ? 'Text via <a href="https://www.youversion.com" target="_blank" rel="noopener">YouVersion</a>.'
  : 'Text via <a href="https://api.bible" target="_blank" rel="noopener">api.bible</a>.';
