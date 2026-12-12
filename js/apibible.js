// Copyrighted translations fetched live, one chapter at a time: API.Bible (NIV, NASB 1995, CSB, and any you
// add with your own key) and Crossway's ESV API. Everyone gets the NIV/NASB/CSB/ESV through the app's key
// server (worker/worker.js, address in SHARED below), which holds the keys. If you enter your own API.Bible key
// in Settings, API.Bible requests go straight there with your key instead.
// Never stored or cached (API.Bible's terms): translations.js keeps only the chapters on screen, in memory.
// Every fetch reports the view to FUMS, and wherever the text shows we show its copyright line and an
// api.bible link.
import { $, chapKey, toast } from './core.js';

// The key server (Cloudflare Worker). Empty = not set up yet: then only your own API.Bible key works.
export const SHARED = 'https://scribble-bible.justinsprangers.workers.dev';

const API_BASES = ['https://rest.api.bible/v1', 'https://api.scripture.api.bible/v1'];
$('#apiKey').value = localStorage.getItem('ib.key') || '';
$('#apiKey').onchange = () => localStorage.setItem('ib.key', $('#apiKey').value.trim());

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
  const line = kind => { const u = readUsage(kind); return u ? `${NAMES[kind]}: ${u.used.toLocaleString()} of ${u.limit.toLocaleString()} ${kind === 'esv' ? 'today' : 'this month'}` : ''; };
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

// ESV (Crossway), through the key server only. -> { verses: {1: 'text', ...} }
export async function fetchEsv(b, c) {
  if (!SHARED) throw new Error('The ESV isn\'t set up in this copy of the app yet.');
  if (!navigator.onLine) throw new Error('Offline. The ESV needs an internet connection.');
  const r = await fetch(`${SHARED}/esv/${chapKey(b, c)}`, { cache: 'no-store' });
  noteUsage('esv', r.headers.get('X-Usage'));
  if (r.status === 429) throw new Error('Today\'s shared ESV limit has been reached. It resets tomorrow.');
  if (!r.ok) throw new Error(`Couldn't load the ESV (${r.status}). Try again in a minute.`);
  const verses = {}, parts = ((await r.json()).text || '').split(/\[(\d+)\]/);
  for (let i = 1; i < parts.length; i += 2) verses[+parts[i]] = parts[i + 1].replace(/\s+/g, ' ').trim();
  return { verses };
}
// Credit lines the publishers require under their text.
export const ESV_NOTICE = 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.';
export const viaHtml = src => src === 'esv'
  ? 'Text from <a href="https://www.esv.org" target="_blank" rel="noopener">esv.org</a>.'
  : 'Text via <a href="https://api.bible" target="_blank" rel="noopener">api.bible</a>.';
