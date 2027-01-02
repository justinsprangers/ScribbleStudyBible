// Scribble Study Bible entry point. Modules:
//   core.js      shared state, constants, helpers, event hooks
//   store.js     IndexedDB saving, migration
//   geometry.js  stroke shapes (SVG paths)
//   page.js      one chapter page (text, ink layers, verse positions)
//   textboxes.js typed text boxes
//   footnotes.js a translation's footnotes in a card on the page (notehtml.js splits them from the online text, noterefs.js links the passages in them)
//   notes.js     sticky notes (icon on the page + panel with typing and handwriting)
//   marks.js     bookmarks and ribbons
//   markdrag.js  drag a bookmark or ribbon onto a verse
//   mystuff.js   My Stuff drawer (bookmarks, notes list, history) and the Back button
//   tagview.js   My Stuff → Tags: groups, subgroups, editing, sorting file (data in tags.js)
//   viewer.js    scrolling/zoom, continuous chapters, opening chapters
//   lasso.js     lasso select: move, resize, recolor, copy, delete ink
//   others.js    other notebooks shown on the page, view only (othermath.js: the parts test.html checks)
//   transfer.js  lasso "To notebook…": move or copy the selection to another notebook
//   sermons.js   sermon pages, markers beside their passages
//   pen.js       pen pressure matching between tablets, pen thickness (Settings → Writing & touch)
//   ink.js       pen/highlighter/eraser input, finger gestures, undo
//   erasering.js the circle that shows where the eraser reaches
//   search.js    references, Words / Topics / Ink / Mine search
//   apibible.js  live API.Bible fetch (NIV, CSB, NKJV and any you add)
//   offline.js   downloaded NIV, CSB and NKJV (30 days at most, renewed when online)
//   commoffline.js  downloaded commentaries (Settings → Bibles & keys)
//   showbibles.js   hide translations you never use (Settings → Bibles & keys)
//   theme.js     dark mode and red letter
//   study.js     Study panel: Parallel translations, Cross-refs
//   translations.js  every translation and where its text comes from (bible.js, texts/, API.Bible)
//   notebooks.js translation switcher: each notebook = a translation + its own notes
//   reading.js   reading plans, daily reading log, streak, progress, auto check-off
//   sync.js      Google sign-in + Firebase sync across devices (firebase-config.js)
//   merge.js     combining what two devices changed (pure); asks.js + review.js: the "which one do you want to keep?" window
//   ui.js        toolbar, menu, picker, keys, backup
//   layout.js    screen layout options (Settings → Device & layout, top bar Layout menu)
//   presets.js   starting layouts with drawings (Settings → Device & layout), and your own saved ones (mylayouts.js)
//   tabs.js      tabs: several places in the Bible and full-screen sermon pages to flip between
//   tour.js      the two tours: how to use it (first run) and set up my screen (Settings → Help & about)
//   feedback.js  Send feedback window (goes to the key server; Settings → Help & about)
import { st, device } from './core.js';
import { layout, open } from './viewer.js';
import './lasso.js';
import './transfer.js';
import './others.js';
import './ink.js';
import './search.js';
import './theme.js';
import { openStudy } from './study.js';
import { loadNotebooks } from './notebooks.js';
import './sermons.js';
import './mystuff.js';
import './sync.js';
import './review.js';
import { startTarget } from './reading.js';
import './print.js';
import './backup.js';
import './custom.js';
import { setTool, applySide } from './ui.js';
import './layout.js';
import './presets.js';
import './tour.js';
import './feedback.js';
import './showbibles.js';
import { startTabs } from './tabs.js';

setTool(device() === 'tablet' ? 'pen' : 'hl');   // phone and computer have no pen
applySide();
layout();
// Page fonts must be loaded before the first page measures its verse positions (fonts load only when asked).
const pageFonts = document.fonts ? Promise.all(['21px "Scribble Serif"', 'italic 21px "Scribble Serif"', '600 34px "Scribble Serif"', '700 12px "Scribble Sans"'].map(f => document.fonts.load(f, 'Aa'))).catch(() => {}) : null;
Promise.all([pageFonts, loadNotebooks(), startTarget().catch(() => null)]).then(async ([, , t]) => {
  await (t ? open(t.b, t.c, t.v) : open(st.b, st.c));
  window.scribbleUp = true;                          // tells the start-up check in index.html all is well
  const own = await startTabs(!!t).catch(e => console.warn('Tabs', e));   // true: the tab already set its Study panel
  if (!own && (device() === 'computer' || (device() === 'tablet' && localStorage.getItem('ib.stStart') === '1')) && localStorage.getItem('ib.stShut') !== '1') openStudy();   // computer, or a tablet on the Study starting layout
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const sw = navigator.serviceWorker, had = !!sw.controller, t0 = Date.now();
  let touched = false, fresh = false, asked = Date.now();
  addEventListener('pointerdown', () => touched = true, { capture: true, once: true });
  addEventListener('keydown', () => touched = true, { capture: true, once: true });
  // A new version took over: reload into it right away if you haven't done anything yet, else the next time the app
  // is in the background (not with a sticky note or side sermon open).
  const busy = () => { const n = document.querySelector('#note'); return !n.hidden && !document.body.classList.contains('sermontab'); };
  sw.addEventListener('controllerchange', () => {
    if (!had) return;                                  // first install, nothing to replace
    if (!touched && Date.now() - t0 < 60000) location.reload(); else fresh = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (fresh) setTimeout(() => { if (document.hidden && !busy()) location.reload(); }, 2000); }
    else if (Date.now() - asked > 3600000) { asked = Date.now(); sw.getRegistration().then(r => r && r.update()).catch(() => {}); }
  });
  sw.register('sw.js', { updateViaCache: 'none' }).catch(e => console.warn('Offline copy not available', e));
}
// Measure the words under older highlights for My Stuff (once; quietly, after the page is up).
setTimeout(() => import('./hlupdate.js').then(m => m.updateHighlights()).catch(e => console.warn('Highlight update failed', e)), 6000);
