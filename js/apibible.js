// Copyrighted translations fetched live, one chapter at a time: API.Bible (NIV, NASB 1995, CSB, and any you
// add with your own key) and Crossway's ESV API. Everyone gets the NIV/NASB/CSB/ESV through the app's key
// server (worker/worker.js, address in SHARED below), which holds the keys. If you enter your own API.Bible key
// in Settings, API.Bible requests go straight there with your key instead.
// Never stored or cached (API.Bible's terms): translations.js keeps only the chapters on screen, in memory.
// Every fetch reports the view to FUMS, and wherever the text shows we show its copyright line and an
// api.bible link.
import { $, chapKey } from './core.js';

// The key server (Cloudflare Worker). Empty = not set up yet: then only your own API.Bible key works.
export const SHARED = 'https://scribble-bible.justinsprangers.workers.dev';

const API_BASES = ['https://rest.api.bible/v1', 'https://api.scripture.api.bible/v1'];
$('#apiKey').value = localStorage.getItem('ib.key') || '';
$('#apiKey').onchange = () => localStorage.setItem('ib.key', $('#apiKey').value.trim());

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
      if (!r.ok) { err = `${r.status} ${r.statusText}`.trim(); if (!viaShared && (r.status === 401 || r.status === 403)) keyRefused = true; continue; }
      const j = await r.json(), d = j.data || {};
      fumsTrack(j.meta && j.meta.fumsToken);
      const verses = {};
      const parts = (d.content || '').split(/\[(\d+)\]/);
      for (let i = 1; i < parts.length; i += 2) verses[+parts[i]] = parts[i + 1].replace(/\s+/g, ' ').trim();
      return { verses, copyright: d.copyright || name };
    } catch (e) { err = e.message; }
  }
  throw new Error(key && keyRefused ? `Couldn't load the ${name}: API.Bible refused the key in Settings (⚙). Clear it (the NIV, NASB and CSB don't need one) or check that your API.Bible plan includes this Bible.`
    : `Couldn't load the ${name} (${err}). Try again in a minute.`);
}

// ESV (Crossway), through the key server only. -> { verses: {1: 'text', ...} }
export async function fetchEsv(b, c) {
  if (!SHARED) throw new Error('The ESV isn\'t set up in this copy of the app yet.');
  if (!navigator.onLine) throw new Error('Offline. The ESV needs an internet connection.');
  const r = await fetch(`${SHARED}/esv/${chapKey(b, c)}`, { cache: 'no-store' });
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
