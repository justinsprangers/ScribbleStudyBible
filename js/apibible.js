// API.Bible: copyrighted translations (NIV, and any others you add) fetched live, one chapter at a time.
// Never stored or cached (API.Bible's terms): translations.js keeps only the chapters on screen, in memory.
// Every fetch reports the view to FUMS, and wherever the text shows we show its copyright line and an
// api.bible link.
import { $, chapKey } from './core.js';

const API_BASES = ['https://rest.api.bible/v1', 'https://api.scripture.api.bible/v1'];
$('#apiKey').value = localStorage.getItem('ib.key') || '';
$('#nivId').value = localStorage.getItem('ib.nivId') || '78a9f6124f344018-01';
$('#apiKey').onchange = () => localStorage.setItem('ib.key', $('#apiKey').value.trim());
$('#nivId').onchange = () => localStorage.setItem('ib.nivId', $('#nivId').value.trim());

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
  if (!key) throw new Error(`Add your API.Bible key in Settings (⚙) to show the ${name}.`);
  if (!navigator.onLine) throw new Error('Offline. The NIV needs an internet connection.');
  const path = `/bibles/${encodeURIComponent(id)}/chapters/${chapKey(b, c)}?content-type=text&include-notes=false&include-titles=false&include-verse-numbers=true`;
  let err = '';
  for (const base of API_BASES) {
    try {
      const r = await fetch(base + path, { headers: { 'api-key': key }, cache: 'no-store' });
      if (!r.ok) { err = `${r.status} ${r.statusText}`; if (r.status === 401 || r.status === 403) break; continue; }
      const j = await r.json(), d = j.data || {};
      fumsTrack(j.meta && j.meta.fumsToken);
      const verses = {};
      const parts = (d.content || '').split(/\[(\d+)\]/);
      for (let i = 1; i < parts.length; i += 2) verses[+parts[i]] = parts[i + 1].replace(/\s+/g, ' ').trim();
      return { verses, copyright: d.copyright || name };
    } catch (e) { err = e.message; }
  }
  throw new Error(`Couldn't load the ${name} (${err}). Check the key and Bible ID in the menu. If your API.Bible plan doesn't include it, add it from the Plan tab in your API.Bible dashboard.`);
}
