// The test site: the same files published at /ScribbleStudyBible-test/ (publish_test.py). Browsers keep storage per web
// address (justinsprangers.github.io), not per folder, so without this both sites would open the same notes. Loaded
// before everything else in every page; does nothing on the real site. On the test site every localStorage and
// sessionStorage key and every IndexedDB database gets "test-" in front. sw.js does the same for its cache, and
// sync.js and the backup folder are off there. The real notes are only ever read, by testsite.html.
(function () {
  if (!/^\/[^/]*-test\//i.test(location.pathname)) return;
  const P = 'test-', get = Storage.prototype.getItem, set = Storage.prototype.setItem, del = Storage.prototype.removeItem;
  const open = IDBFactory.prototype.open, drop = IDBFactory.prototype.deleteDatabase, list = IDBFactory.prototype.databases;
  Storage.prototype.getItem = function (k) { return get.call(this, P + k); };
  Storage.prototype.setItem = function (k, v) { return set.call(this, P + k, v); };
  Storage.prototype.removeItem = function (k) { return del.call(this, P + k); };
  IDBFactory.prototype.open = function (name, ...v) { return open.call(this, P + name, ...v); };
  IDBFactory.prototype.deleteDatabase = function (name) { return drop.call(this, P + name); };
  if (list) IDBFactory.prototype.databases = async function () {
    return (await list.call(this)).filter(d => d.name.startsWith(P)).map(d => ({ ...d, name: d.name.slice(P.length) }));
  };
  window.SCRIBBLE_TEST = {
    realSettings() {                                      // the real site's settings, without sync bookkeeping or Bible downloads (those use up the shared monthly limit)
      const out = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('ib.') && !/^ib\.(sync|off)/.test(k)) out[k] = get.call(localStorage, k); }
      return out;
    },
    ownSettings() { const out = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(P)) out.push(k.slice(P.length)); } return out; },
    openReal: () => open.call(indexedDB, 'scribble'),
  };
  // Its own name and icon, so an installed test app can't be mistaken for the real one.
  const link = (rel, href) => document.querySelectorAll(`link[rel="${rel}"]`).forEach(l => l.href = href);
  link('manifest', 'manifest-test.json'); link('icon', 'icon-test.svg'); link('apple-touch-icon', 'icons/test-180.png');
  const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.append(m);
  addEventListener('DOMContentLoaded', () => {
    document.title = 'TEST · ' + document.title;
    const bar = document.querySelector('#bar'); if (!bar) return;
    const a = document.createElement('a');
    a.id = 'testPill'; a.href = 'testsite.html'; a.textContent = 'TEST'; a.title = 'This is the test site. Tap to copy your notes here or start over.';
    bar.prepend(a);
  });
})();
