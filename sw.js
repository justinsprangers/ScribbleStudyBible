// Offline cache. App files: all served from this version's cache, which is filled in one go when the version installs,
// so old and new files never mix (GitHub Pages refreshes each file separately for ~10 minutes after a push; a mix
// blanked the app right after v127). A new version installs in the background; main.js reloads into it.
// On localhost: network first, so edits show up at once.
// The AI library from cdn.jsdelivr.net and the Firebase SDK from gstatic (pinned versions): cache first, kept across app updates.
// Study texts (texts/<tr>/<BOOK>.json) are cached the first time each book is opened.
// Commentaries not on the device load from bible.helloao.org, cached in scribble-comm.
// The AI model files are cached by Transformers.js itself ("transformers-cache"); leave that alone.
// An empty app file from the server (a bad GitHub Pages deploy once served some files as 0 bytes, which blanked
// the app) is never cached and never used: the cached copy is served instead, and an update with an empty file
// doesn't install, so the last good version keeps running.
const VERSION = 'scribble-v172';
// The test site (js/testsite.js) shares this address's caches with the real one: its app cache has its own name.
const PRE = /^\/[^/]*-test\//i.test(location.pathname) ? 'test-' : '', CACHE = PRE + VERSION;
const LIB = 'scribble-lib';
const COMM = 'scribble-comm';      // commentary chapters loaded online (public domain), kept across app updates
const FILES = ['./', 'index.html', 'style.css', 'fonts/NotoSerif-latin.woff2', 'fonts/NotoSerif-latin-ext.woff2', 'fonts/NotoSerif-Italic-latin.woff2', 'fonts/NotoSerif-Italic-latin-ext.woff2', 'fonts/Roboto-Bold-latin.woff2', 'fonts/Roboto-Bold-latin-ext.woff2', 'js/core.js', 'js/store.js', 'js/geometry.js', 'js/page.js', 'js/textboxes.js', 'js/notes.js', 'js/marks.js', 'js/markdrag.js', 'js/sermons.js', 'js/mystuff.js', 'js/viewer.js', 'js/readline.js', 'js/notehtml.js', 'js/noterefs.js', 'js/commlist.js', 'js/latin.js', 'js/versesplit.js', 'js/footnotes.js', 'js/lasso.js', 'js/erasering.js', 'js/transfer.js', 'js/others.js', 'js/othermath.js', 'js/ink.js', 'js/pen.js', 'js/penmath.js', 'js/search.js', 'js/apibible.js', 'js/offline.js', 'js/commoffline.js', 'js/showbibles.js', 'js/translations.js', 'js/notebooks.js', 'js/words.js', 'js/hebstress.js', 'js/wordmatch.js', 'js/commentary.js', 'js/parallels.js', 'js/theme.js', 'js/study.js', 'js/sync.js', 'js/merge.js', 'js/asks.js', 'js/review.js', 'js/trash.js', 'js/compare.js', 'js/print.js', 'js/handwriting.js', 'js/hwworker.js', 'js/backup.js', 'js/tags.js', 'js/tagview.js', 'js/dict.js', 'js/images.js', 'js/custom.js', 'js/olivetree.js', 'js/layout.js', 'js/presets.js', 'js/mylayouts.js', 'js/tour.js', 'js/feedback.js', 'privacy.html', 'js/tabs.js', 'js/xletters.js', 'js/otparse.js', 'js/copy.js', 'js/hlupdate.js', 'test.html', 'js/selftest.js', 'js/reading.js', 'js/firebase-config.js', 'js/ui.js', 'js/main.js', 'bible.js', 'topics.js', 'manifest.json', 'icon.svg', 'icon-test.svg', 'manifest-test.json', 'testsite.html', 'js/testsite.js', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
const SUMS = {"./": "b07c30b5f569f168", "index.html": "b07c30b5f569f168", "style.css": "c5c44cb9eb2af872", "fonts/NotoSerif-latin.woff2": "764b9acf65e84ed7", "fonts/NotoSerif-latin-ext.woff2": "2c90fbe04c7015cf", "fonts/NotoSerif-Italic-latin.woff2": "979d44e966e81c9f", "fonts/NotoSerif-Italic-latin-ext.woff2": "03757469041fc735", "fonts/Roboto-Bold-latin.woff2": "bb35d6080171a2af", "fonts/Roboto-Bold-latin-ext.woff2": "dcf2bbbeb259432b", "js/core.js": "1cc69d631c74c0c4", "js/store.js": "b685b24a8ade56f3", "js/geometry.js": "78a0ae5017131b3a", "js/page.js": "38c05f3ba7572661", "js/textboxes.js": "8b2f8c2a9990831d", "js/notes.js": "4318c099c1f854d5", "js/marks.js": "7f1ba03ee41ebf76", "js/markdrag.js": "005cce816b89f19d", "js/sermons.js": "7ee9be9bf29b6de5", "js/mystuff.js": "f32b9bbf23f76405", "js/viewer.js": "d3dfe2a53f4e0ab3", "js/readline.js": "bffb0495ba37354a", "js/notehtml.js": "dc04cdd2d17336ed", "js/noterefs.js": "68b613c784c6ce64", "js/commlist.js": "27228d69e593b031", "js/latin.js": "930aab5d408b15fb", "js/versesplit.js": "6e4e71ad42b03d0b", "js/footnotes.js": "679a5c44a203709a", "js/lasso.js": "c831ed4e010f618d", "js/erasering.js": "84fdbb7d4af7e62a", "js/transfer.js": "93a2c8291333223c", "js/others.js": "7a9de5f9096f60a7", "js/othermath.js": "470d169a2533e155", "js/ink.js": "a32948e4943fdf3a", "js/pen.js": "37236d353f2dc2e4", "js/penmath.js": "0ef6ca90acc869ef", "js/search.js": "db2a471dbb4d4482", "js/apibible.js": "14a01648be0db0ab", "js/offline.js": "3cfe1867ac30455e", "js/commoffline.js": "5e7ac6f7b04b906f", "js/showbibles.js": "0efa100cd585418b", "js/translations.js": "3655b3f088ee0cc4", "js/notebooks.js": "326e97e52ac3bf2d", "js/words.js": "9bfd3cc570fc063e", "js/hebstress.js": "a2ca513fadd47cfa", "js/wordmatch.js": "4a8b7ce60549e34d", "js/commentary.js": "c93f14939ad938e6", "js/parallels.js": "f3c33236c5f3c143", "js/theme.js": "a19b92bc2ae4d70e", "js/study.js": "6b0f0d2479496db9", "js/sync.js": "0c4c91fcdeb0971e", "js/merge.js": "c0475a668125faca", "js/asks.js": "ca5ae979eca7b472", "js/review.js": "6c8de3c605c2299b", "js/trash.js": "94227009f109f53c", "js/compare.js": "293a7ceaf695d5f4", "js/print.js": "d24fb06c2f3116f6", "js/handwriting.js": "44b2080c3c82a5c4", "js/hwworker.js": "f3095bac8b1561c9", "js/backup.js": "dd9c28a9bab6b850", "js/tags.js": "1a00246392159c09", "js/tagview.js": "d04e50984c441a46", "js/dict.js": "355fa6caffd918f0", "js/images.js": "1828d424d58c65f5", "js/custom.js": "3d17bc96390afcb6", "js/olivetree.js": "e51ed5347e1b828a", "js/layout.js": "e34f25e03e6ef636", "js/presets.js": "48a248d22b0bacaa", "js/mylayouts.js": "e8bc25ff6d084cf2", "js/tour.js": "c6eadc4e74e1b5dd", "js/feedback.js": "84c9b89112d3df60", "privacy.html": "1b59cd538b7d5f6a", "js/tabs.js": "b8a0673542bc90c8", "js/xletters.js": "d895cef0ca601945", "js/otparse.js": "2883e7a968324550", "js/copy.js": "13881554f1b52057", "js/hlupdate.js": "90fdf67119691142", "test.html": "5345ae350386a0f5", "js/selftest.js": "ad5c0bfbcb49fd63", "js/reading.js": "da66d466372dd2df", "js/firebase-config.js": "f6ed43fbf40756cb", "js/ui.js": "b39b853422579252", "js/main.js": "c05efa9ee1592194", "bible.js": "5076947231896fa7", "topics.js": "55e9abf9a9beb856", "manifest.json": "279ddc8419cde65e", "icon.svg": "978b9bba573a1607", "icon-test.svg": "75669a9fd9c45adb", "manifest-test.json": "46ab0c2147f7032d", "testsite.html": "718f6104d39f66b2", "js/testsite.js": "7e581dabeac80d03", "icons/icon-192.png": "403ba70a97a0a83a", "icons/apple-touch-icon.png": "535ad6d558aad2d4"};
const sum = async r => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(await r.clone().arrayBuffer()).filter(b => b !== 13)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
const DEV = location.hostname === 'localhost';
const APP = new Set(FILES.map(f => new URL(f, location.href).pathname));
const empty = async r => r.headers.get('content-length') === '0' || !(await r.clone().blob()).size;
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(async f => {
  const r = await fetch(f, { cache: 'reload' });
  // SUMS (release.py): a file that isn't this version's yet stops the update; the browser tries again later.
  if (!r.ok || await empty(r) || (!DEV && await sum(r) !== SUMS[f])) throw new Error('bad file from the server: ' + f);   // keep the old version
  await c.put(f, r);
}))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith(PRE + 'scribble-v') && k !== CACHE) || (!PRE && k.startsWith('inkbible-'))).map(k => caches.delete(k))))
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
  if (u.hostname === 'bible.helloao.org' && !u.pathname.endsWith('/complete.json')) {       // commentaries: cache first, so a chapter read once works offline
    e.respondWith(caches.open(COMM).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }))));
    return;
  }
  if (u.origin !== location.origin) return;   // API.Bible, the model host, etc. go straight to the network
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  if (!DEV && APP.has(u.pathname)) {
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
    return;
  }
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(async r => {
    if (r.ok && await empty(r)) return (await cached()) || r;
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(cached));
});
