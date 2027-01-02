// Sign-in and sync (Firebase Auth + Firestore). Everything still lives on the device first (IndexedDB,
// store.js) and works offline. When you're signed in, each changed record is copied to Firestore at
// users/<uid>/docs/<key> as {k, t, v: JSON | del: true, st: server time}, and changes from your other
// devices come back live. A record changed on two devices before they synced is merged (merge.js): "_syncbase/<uid>/<key>"
// keeps a short summary of each record as of the last sync, so the merge can tell removed from never there. What both
// devices changed differently waits in "_ask/<key>" for the user to pick (asks.js, review.js).
// The Firebase SDK loads from gstatic (pinned version, cached by sw.js) only once you've signed in.
import { $, toast, ask, emit } from './core.js';
import { loadLayouts } from './mylayouts.js';
import { writeHooks, allRecords, idb, rawPut, rawDelete, remoteBase, getMeta, putMeta } from './store.js';
import { reload, pages } from './viewer.js';
import { loadMarks } from './marks.js';
import { loadNotebooks } from './notebooks.js';
import { loadSermons } from './sermons.js';
import { firebaseConfig } from './firebase-config.js';
import { merge3, digest } from './merge.js';
import { ASK, withAsks } from './asks.js';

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
  else if (!state.based) await firstBases();
  if (my !== startN) return;
  listen();
  render();
}
const BASE = (uid, k = '') => `_syncbase/${uid}/${k}`;
// The first start with v165: what's here and has nothing waiting to go up is what the cloud had, so remember it as that.
async function firstBases() {
  const all = await allRecords(), uid = user.uid;
  await idb('readwrite', s => { for (const [k, v] of Object.entries(all)) if (!SKIP(k) && !dirty[k] && k in state.known) { const d = digest(k, v); if (d) s.put(d, BASE(uid, k)); } return null; });
  state.based = true; saveState();
}
async function fresh(u) {
  await idb('readwrite', s => s.delete(IDBKeyRange.bound(BASE(u.uid), BASE(u.uid) + '\uffff')));
  state = { seen: 0, known: {}, init: false, based: true, mark: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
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
      if (SKIP(k) || t <= (state.known[k] ?? -1) || t === sending[k]) continue;   // already have it (e.g. our own write)
      if (!(await incoming(k, t, x.del ? undefined : JSON.parse(x.v)))) continue;
      changed.push(k);
    }
    await keepNotebooks(changed);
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

// One record from the cloud: put it in place, or merge it with what changed here since the last sync. Reading, merging and
// writing (with the new base and any question for the user) happen in one database step, so nothing typed meanwhile is lost.
const sending = {};                              // key -> time of our own upload on its way: its echo isn't news
const live = new Set(), pics = new Set();       // notebooks that must stay (writing merged into them); pictures another device deleted
async function incoming(k, t, theirs) {
  const uid = user.uid, bk = BASE(uid, k);
  let did = false, asked = false;
  await idb('readwrite', s => {
    const read = (key, then) => { const r = s.get(key); r.onsuccess = () => then(r.result); };
    read(k, mine => read(bk, base => read(ASK + k, ask => {
      if (t <= (state.known[k] ?? -1) || t === sending[k]) return;                      // came in another way meanwhile
      const mineT = dirty[k], newer = mineT > t;
      let v = theirs, up = false;
      if (mineT) {                                                 // changed on both sides since the last sync
        const m = merge3(k, base, mine, theirs, newer);
        if (!m) { if (newer) { state.known[k] = t; return; } }     // no merge rule: the newer one wins (ours goes up)
        else {
          v = m.v;
          up = JSON.stringify(v) !== JSON.stringify(theirs);
          if (m.asks.length) { s.put(withAsks(ask, k, m.asks, [mineT, t], newer), ASK + k); asked = true; }
          if (v !== undefined && !k.startsWith('_') && k.includes('/')) live.add(k.split('/')[0]);
        }
      }
      if (k.startsWith('_img/') && v === undefined) pics.add(k); else if (v === undefined) s.delete(k); else s.put(v, k);
      const d = digest(k, theirs); if (d) s.put(d, bk); else s.delete(bk);
      if (!remoteBase.has(k)) remoteBase.set(k, { d: digest(k, mine), t });
      state.known[k] = t;
      if (up) dirty[k] = Date.now(); else delete dirty[k];
      did = true;
    })));
    return null;
  });
  if (asked) { dirty[ASK + k] = Date.now(); saveDirty(); emit('synced', [ASK + k]); }
  if (pics.size) setTimeout(checkPics, 20000);
  return did;
}
// A notebook deleted on one device while another wrote in it comes back with that writing.
async function keepNotebooks(keys) {
  const list = (await getMeta('_notebooks')) || [];
  state.nbs = { ...state.nbs, ...Object.fromEntries(list.map(n => [n.id, n])) };
  if (keys.includes('_notebooks')) for (const k of Object.keys(dirty)) if (!k.startsWith('_') && k.includes('/') && await getMeta(k)) live.add(k.split('/')[0]);
  const lost = [...live].filter(id => !list.some(n => n.id === id));
  live.clear();
  if (!lost.length || !list.length) return;
  await putMeta('_notebooks', [...list, ...lost.map(id => state.nbs[id] || { id, name: 'Recovered notebook', tr: 'bsb' })]);
  if (!keys.includes('_notebooks')) keys.push('_notebooks');
}
// A picture deleted on another device goes here too, unless a page still shows it (it was moved here): then it goes back up.
async function checkPics() {
  const list = [...pics]; pics.clear(); if (!list.length) return;
  const used = new Set(Object.entries(await allRecords()).filter(([k]) => !k.startsWith('_')).flatMap(([, r]) => (r.imgs || []).map(i => '_img/' + i.id)));
  for (const k of list) if (!used.has(k)) await rawDelete(k); else if (await getMeta(k)) dirty[k] = Date.now();
  saveDirty(); pushSoon();
}

// Show what came in: re-read marks / notebooks / sermons, and redraw open chapters (not mid-stroke).
let down = false;
addEventListener('pointerdown', () => down = true, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => down = false, true);
async function refresh(keys) {
  emit('synced', keys);
  if (keys.includes('_marks')) await loadMarks();
  if (keys.includes('_layouts')) await loadLayouts();
  if (keys.includes('_notebooks')) await loadNotebooks();
  if (keys.some(k => k.startsWith('_sermon/'))) {
    while (down) await new Promise(r => setTimeout(r, 300));   // not under a stroke: an open sermon may be redrawn
    await loadSermons();
  }
  const open = new Set(pages.map(p => p.key));
  if (keys.includes('_notebooks') || keys.some(k => open.has(k))) reloadWhenIdle();
}
function reloadWhenIdle() {
  const typing = document.activeElement && document.activeElement.matches('.tb textarea, #note textarea');
  if (down || typing || document.querySelector('.lsel')) { setTimeout(reloadWhenIdle, 1500); return; }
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
      const val = await idb('readonly', s => s.get(k)), knownBefore = state.known[k];
      let theirs = null, sent = false;
      // Check the cloud copy first: if another device changed it since we last saw it (both were offline), take theirs in
      // and merge here (incoming); the result goes up on the next round.
      await runTransaction(db, async tx => {
        const cur = await tx.get(docRef(k)), c = cur.exists() ? cur.data() : null;
        theirs = null; sent = false;
        if (c && (c.t || 0) > (knownBefore ?? -1) && (c.t || 0) !== t) { theirs = c; return; }
        const data = { k, t: c && c.t !== t ? Math.max(t, (c.t || 0) + 1) : t, st: serverTimestamp() };   // always later than the last one, even if this device's clock is behind
        if (val === undefined) data.del = true;
        else {
          data.v = JSON.stringify(val);
          if (data.v.length > MAX) throw Object.assign(new Error('too big'), { big: true });
        }
        tx.set(docRef(k), data); sent = data.t;
        sending[k] = data.t;
      }).catch(e => {
        delete sending[k]; theirs = null; sent = false;
        if (!e.big) throw e;
        delete dirty[k]; toast(`${k} is too big to sync (it stays on this device)`);
      });
      if (theirs) { delete sending[k]; if (await incoming(k, theirs.t, theirs.del ? undefined : JSON.parse(theirs.v))) merged.push(k); return; }
      if (sent) {
        const d = digest(k, val), bk = BASE(user.uid, k);
        await idb('readwrite', s => { const r = s.get(bk); r.onsuccess = () => {        // unless something newer came in meanwhile
          if (sent > (state.known[k] ?? -1)) { state.known[k] = sent; if (d) s.put(d, bk); else s.delete(bk); }
        }; return null; });
        delete sending[k];
      }
      if (dirty[k] === t) delete dirty[k];
    }));
    if (merged.length) { await keepNotebooks(merged); refresh(merged); }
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
