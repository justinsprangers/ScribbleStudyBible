// Sign-in and sync (Firebase Auth + Firestore). Everything still lives on the device first (IndexedDB,
// store.js) and works offline. When you're signed in, each changed record is copied to Firestore at
// users/<uid>/docs/<key> as {k, t, v: JSON | del: true, st: server time}, and changes from your other
// devices come back live. Per record (a chapter page, _marks, a sermon...), the newest change wins.
// The Firebase SDK loads from gstatic (pinned version, cached by sw.js) only once you've signed in.
import { $, toast, ask, emit } from './core.js';
import { writeHooks, allRecords, idb, rawPut, rawDelete } from './store.js';
import { reload, pages } from './viewer.js';
import { loadMarks } from './marks.js';
import { loadNotebooks } from './notebooks.js';
import { loadSermons } from './sermons.js';
import { firebaseConfig } from './firebase-config.js';
import { mergeRecords } from './merge.js';

const CDN = 'https://www.gstatic.com/firebasejs/13.5.0/';
const SKIP = k => k === '_bnotes' || k.startsWith('_sync') || k.startsWith('_trash/') || k.startsWith('_hw/');   // per device: BibleNotes copy, sync bookmark, trash, handwriting index
const MAX = 900000;                                             // Firestore documents max out at 1 MiB

// Local changes not yet in the cloud {key: time}. Kept across restarts (and while signed out).
const dirty = JSON.parse(localStorage.getItem('ib.syncDirty') || '{}');
const saveDirty = () => localStorage.setItem('ib.syncDirty', JSON.stringify(dirty));
writeHooks.push(keys => {
  const t = Date.now();
  for (const k of keys) if (!SKIP(k)) dirty[k] = t;
  saveDirty(); pushSoon();
});

let fb = null, auth, db, user = null, unsub = null, state = null, lastSync = 0, err = '';
// Per account: seen = newest server time already read; known = {key: time} of what this device has.
const saveState = () => user && localStorage.setItem('ib.sync.' + user.uid, JSON.stringify(state));

async function load() {
  if (window.SCRIBBLE_TEST) throw new Error('Sync is off on the test site.');   // it must never reach the real notes in the cloud
  if (fb) return fb;
  const [app, au, fs] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(CDN + f)));
  const a = app.initializeApp(firebaseConfig);
  auth = au.getAuth(a);
  db = fs.getFirestore(a);
  fb = { au, fs };
  au.onAuthStateChanged(auth, started);
  return fb;
}

// The "already downloaded up to here" bookmark is in localStorage, but the data is in IndexedDB. If the
// database is replaced or emptied (a browser clean-up, the InkBible -> Scribble rename) while the bookmark
// survives, sync would never download again. So the bookmark carries an id that is also written into the
// database; when the database doesn't have it, start over and download everything.
const MARK = uid => '_syncmark/' + uid;
let startN = 0;
async function started(u) {
  const my = ++startN;                    // a newer sign-in callback supersedes this one (no double listeners)
  if (unsub) { unsub(); unsub = null; }
  user = u; err = '';
  if (!u) { state = null; render(); return; }
  localStorage.setItem('ib.syncOn', '1');
  state = JSON.parse(localStorage.getItem('ib.sync.' + u.uid) || 'null');
  const mark = await idb('readonly', s => s.get(MARK(u.uid))).catch(() => null);
  if (!state || !state.mark || state.mark !== mark) await fresh(u);
  if (my !== startN) return;
  listen();
  render();
}
async function fresh(u) {
  state = { seen: 0, known: {}, init: false, mark: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
  await rawPut(MARK(u.uid), state.mark);
  localStorage.setItem('ib.sync.' + u.uid, JSON.stringify(state));
}
// Settings: download everything from the cloud again (keeps anything newer on this device).
async function redownload() {
  if (!user) return;
  if (unsub) { unsub(); unsub = null; }
  await fresh(user);
  toast('Downloading everything from your account…');
  listen(); render();
}

const docRef = k => fb.fs.doc(db, 'users', user.uid, 'docs', encodeURIComponent(k));

// ---- cloud -> device
function listen() {
  const { collection, query, where, orderBy, onSnapshot, Timestamp } = fb.fs;
  const q = query(collection(db, 'users', user.uid, 'docs'), where('st', '>=', Timestamp.fromMillis(state.seen)), orderBy('st'));
  let first = true;
  unsub = onSnapshot(q, async snap => {
    const cloudKeys = new Set(), changed = [];
    let seen = state.seen;
    for (const c of snap.docChanges()) {
      const d = c.doc;
      if (c.type === 'removed' || d.metadata.hasPendingWrites) continue;
      const x = d.data(), k = x.k ?? decodeURIComponent(d.id), t = x.t || 0;
      if (x.st) seen = Math.max(seen, x.st.toMillis());
      cloudKeys.add(k);
      if (SKIP(k) || t <= (state.known[k] ?? -1)) continue;   // already have it (e.g. our own write)
      const theirs = x.del ? undefined : JSON.parse(x.v);
      if (dirty[k]) {                                           // changed on both sides since the last sync
        const mine = await idb('readonly', s => s.get(k));
        const m = mergeRecords(k, mine, theirs);
        state.known[k] = t;
        if (m !== null) { if (m === undefined) await rawDelete(k); else await rawPut(k, m); dirty[k] = Date.now(); changed.push(k); continue; }
        if (dirty[k] > t) continue;                             // no merge rule: the newer one wins (ours goes up)
      }
      if (x.del) await rawDelete(k); else await rawPut(k, theirs);
      state.known[k] = t;
      if (dirty[k]) delete dirty[k];
      changed.push(k);
    }
    state.seen = seen;
    if (first) {
      first = false;
      // First time this account is used here: send up whatever this device has that the cloud doesn't.
      if (!state.init) {
        const all = await allRecords();
        for (const [k, v] of Object.entries(all)) if (!SKIP(k) && !cloudKeys.has(k) && !(k in state.known)) dirty[k] ??= (v && v.updated) || Date.now();
        state.init = true;
      }
      pushSoon(500);
    }
    saveDirty(); saveState();
    lastSync = Date.now(); err = '';
    render();
    if (changed.length) refresh(changed);
  }, e => { err = e.message; render(); });
}

// Show what came in: re-read marks / notebooks / sermons, and redraw open chapters (not mid-stroke).
let down = false;
addEventListener('pointerdown', () => down = true, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => down = false, true);
async function refresh(keys) {
  emit('synced', keys);
  if (keys.includes('_marks')) await loadMarks();
  if (keys.includes('_notebooks')) await loadNotebooks();
  if (keys.some(k => k.startsWith('_sermon/'))) {
    while (down) await new Promise(r => setTimeout(r, 300));   // not under a stroke: an open sermon may be redrawn
    await loadSermons();
  }
  const open = new Set(pages.map(p => p.key));
  if (keys.includes('_notebooks') || keys.some(k => open.has(k))) reloadWhenIdle();
}
function reloadWhenIdle() {
  if (down || document.querySelector('.lsel')) { setTimeout(reloadWhenIdle, 1500); return; }
  reload();
}

// ---- device -> cloud
let pushT, pushing = false;
function pushSoon(ms = 2000) { if (!user) return; clearTimeout(pushT); pushT = setTimeout(push, ms); }
async function push() {
  if (!user || pushing) return;
  const keys = Object.keys(dirty);
  if (!keys.length) { render(); return; }
  if (!navigator.onLine) { render(); return; }
  pushing = true; render();
  let retry = 0;
  try {
    const { runTransaction, serverTimestamp } = fb.fs;
    const merged = [];
    for (let i = 0; i < keys.length; i += 20) await Promise.all(keys.slice(i, i + 20).map(async k => {
      const t = dirty[k];
      let val = await idb('readonly', s => s.get(k)), mergedFrom = null;
      const knownBefore = state.known[k];
      // Check the cloud copy first: if another device changed it since we last saw it (both were offline),
      // merge the two instead of overwriting theirs.
      await runTransaction(db, async tx => {
        const cur = await tx.get(docRef(k)), c = cur.exists() ? cur.data() : null;
        let v = val;
        mergedFrom = null;
        if (c && (c.t || 0) > (state.known[k] ?? -1) && (c.t || 0) !== t) {
          const m = mergeRecords(k, val, c.del ? undefined : JSON.parse(c.v));
          if (m !== null) { v = m; mergedFrom = c.t; }
          else if ((c.t || 0) > t) { v = c.del ? undefined : JSON.parse(c.v); mergedFrom = c.t; }   // theirs is newer
        }
        const data = { k, t: Math.max(t, (mergedFrom || 0) + 1), st: serverTimestamp() };
        if (v === undefined) data.del = true;
        else {
          data.v = JSON.stringify(v);
          if (data.v.length > MAX) throw Object.assign(new Error('too big'), { big: true });
        }
        tx.set(docRef(k), data);
        val = v; state.known[k] = data.t;      // before the write lands, so the echo from the cloud is skipped
      }).catch(e => {
        mergedFrom = null;
        if (knownBefore === undefined) delete state.known[k]; else state.known[k] = knownBefore;
        if (!e.big) throw e;
        delete dirty[k]; toast(`${k} is too big to sync (it stays on this device)`);
      });
      if (mergedFrom !== null) { if (val === undefined) await rawDelete(k); else await rawPut(k, val); merged.push(k); }
      if (dirty[k] === t) delete dirty[k];
    }));
    if (merged.length) refresh(merged);
    lastSync = Date.now(); err = '';
  } catch (e) { err = e.message; retry = 60000; }
  finally {
    pushing = false;
    saveDirty(); saveState(); render();
    if (Object.keys(dirty).length) pushSoon(retry || 2000);
  }
}
addEventListener('online', () => pushSoon(500));
addEventListener('visibilitychange', () => { if (document.hidden) push(); });

// ---- account
async function signIn() {
  try { await load(); } catch (e) { ask("Couldn't load sign-in (check your connection): " + e.message, { alert: true }); return; }
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = fb.au;
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, p); }
  catch (e) {
    if (/popup-blocked|operation-not-supported|web-storage-unsupported/.test(e.code)) await signInWithRedirect(auth, p);
    else if (!/popup-closed|cancelled-popup/.test(e.code)) ask('Sign-in failed: ' + e.message, { alert: true });
  }
}
async function signOut() {
  await push();
  localStorage.removeItem('ib.syncOn');
  await fb.au.signOut(auth);
  toast('Signed out. Your notes stay on this device.');
}
async function deleteCloud() {
  if (!(await ask('Delete everything this account has saved in the cloud? Notes on this device stay here. Sign out on your other devices too, or they will start uploading again as you write.', { ok: 'Delete' }))) return;
  const { collection, getDocs, writeBatch } = fb.fs;
  try {
    if (unsub) { unsub(); unsub = null; }
    const snap = await getDocs(collection(db, 'users', user.uid, 'docs'));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = writeBatch(db);
      for (const d of snap.docs.slice(i, i + 400)) b.delete(d.ref);
      await b.commit();
    }
    localStorage.removeItem('ib.sync.' + user.uid);
    localStorage.removeItem('ib.syncOn');
    // The sign-in record (email) goes too. Google only allows that soon after signing in; otherwise just sign out.
    const gone = await fb.au.deleteUser(auth.currentUser).then(() => true, () => false);
    if (!gone) await fb.au.signOut(auth);
    const n = `Deleted ${snap.docs.length} item(s) from the cloud`;
    if (gone) toast(n + ', and your sign-in record');
    else ask(n + ' and signed out. Your email is still listed as a past sign-in. To remove that too, sign in again and tap Delete my cloud data right away.', { alert: true });
  } catch (e) { ask('Delete failed: ' + e.message, { alert: true }); }
}

// ---- menu
function render() {
  const n = Object.keys(dirty).length;
  const time = lastSync ? new Date(lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  $('#syncIn').disabled = !!window.SCRIBBLE_TEST;
  $('#syncStatus').textContent = window.SCRIBBLE_TEST ? 'Sync is off on the test site, so nothing here can change your real notes.' : !user
    ? 'Sign in to keep your notes on all your devices. Without it, everything stays on this device only.'
    : `Signed in as ${user.email}. ` + (err ? `Sync problem: ${err}` : pushing ? 'Syncing…'
      : !navigator.onLine ? `Offline: ${n} change(s) will sync when you're back online.`
      : n ? `${n} change(s) waiting to sync.` : `Up to date${time ? ' (' + time + ')' : ''}.`);
  $('#syncIn').hidden = !!user;
  for (const id of ['syncNow', 'syncAgain', 'syncOut', 'syncDel']) $('#' + id).hidden = !user;
}
$('#syncIn').onclick = signIn;
$('#syncNow').onclick = () => push();
$('#syncOut').onclick = signOut;
$('#syncDel').onclick = deleteCloud;
$('#syncAgain').onclick = redownload;
render();
if (localStorage.getItem('ib.syncOn') && !window.SCRIBBLE_TEST) load().catch(e => { err = e.message; render(); });
