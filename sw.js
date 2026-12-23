// Offline cache. App files: network first (so updates show up), cached copy when offline.
// The AI library from cdn.jsdelivr.net and the Firebase SDK from gstatic (pinned versions): cache first, kept across app updates.
// Study texts (texts/<tr>/<BOOK>.json) are cached the first time each book is opened.
// Commentaries not on the device load from bible.helloao.org, cached in scribble-comm.
// The AI model files are cached by Transformers.js itself ("transformers-cache"); leave that alone.
// An empty app file from the server (a bad GitHub Pages deploy once served some files as 0 bytes, which blanked
// the app) is never cached and never used: the cached copy is served instead, and an update with an empty file
// doesn't install, so the last good version keeps running.
const VERSION = 'scribble-v127';
const LIB = 'scribble-lib';
const COMM = 'scribble-comm';      // commentary chapters loaded online (public domain), kept across app updates
const FILES = ['./', 'index.html', 'style.css', 'fonts/NotoSerif-latin.woff2', 'fonts/NotoSerif-latin-ext.woff2', 'fonts/NotoSerif-Italic-latin.woff2', 'fonts/NotoSerif-Italic-latin-ext.woff2', 'fonts/Roboto-Bold-latin.woff2', 'fonts/Roboto-Bold-latin-ext.woff2', 'js/core.js', 'js/store.js', 'js/geometry.js', 'js/page.js', 'js/textboxes.js', 'js/notes.js', 'js/marks.js', 'js/sermons.js', 'js/mystuff.js', 'js/viewer.js', 'js/lasso.js', 'js/ink.js', 'js/search.js', 'js/apibible.js', 'js/translations.js', 'js/notebooks.js', 'js/words.js', 'js/commentary.js', 'js/parallels.js', 'js/theme.js', 'js/study.js', 'js/sync.js', 'js/merge.js', 'js/trash.js', 'js/compare.js', 'js/print.js', 'js/handwriting.js', 'js/hwworker.js', 'js/backup.js', 'js/tags.js', 'js/dict.js', 'js/images.js', 'js/custom.js', 'js/olivetree.js', 'js/layout.js', 'js/tour.js', 'js/tabs.js', 'js/otparse.js', 'js/copy.js', 'js/hlupdate.js', 'test.html', 'js/selftest.js', 'js/reading.js', 'js/firebase-config.js', 'js/ui.js', 'js/main.js', 'bible.js', 'topics.js', 'manifest.json', 'icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
const empty = async r => r.headers.get('content-length') === '0' || !(await r.clone().blob()).size;
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => Promise.all(FILES.map(async f => {
  const r = await fetch(f, { cache: 'no-cache' });
  if (!r.ok || await empty(r)) throw new Error('bad file from the server: ' + f);   // keep the old version
  await c.put(f, r);
}))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith('scribble-v') && k !== VERSION) || k.startsWith('inkbible-')).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'cdn.jsdelivr.net' || (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/'))) {
    e.respondWith(caches.open(LIB).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }))));
    return;
  }
  if (u.hostname === 'bible.helloao.org') {       // commentaries: cache first, so a chapter read once works offline
    e.respondWith(caches.open(COMM).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }))));
    return;
  }
  if (u.origin !== location.origin) return;   // API.Bible, the model host, etc. go straight to the network
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(async r => {
    if (r.ok && await empty(r)) return (await cached()) || r;
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(cached));
});
