// Self-test page (test.html, Settings → Run self-test). Read-only checks of the easy-to-break parts:
// the app starts, every offline file exists, sync merging, scribble detection, layout constants.
// Add a check with t('section', 'what it checks', () => true/false or throw). Keep it read-only.
import { snapshot, diff, inUse, keysOf, freeName } from './mylayouts.js';
import { penState, penButton, hoverButton, airClick, isAndroid, PAGE_W, ZONE, SPLIT, st, offX, zoneOf, zoneAtScreen, zoneAt, inkColor, lstar, clearInkColors, DEFAULT_HL, pickDevice, simpleStart, PRESETS, presetKeys, presetOn, SIMPLE } from './core.js';
import { groupRefs, findPhrase } from './xletters.js';
import { strokeD, hasScribble, scribbleHits, segDist, bbox, pathLength, snapSpan, tinyHl } from './geometry.js';
import { merge3, digest, withIds } from './merge.js';
import { answer } from './asks.js';
import { hebSyllables } from './hebstress.js';
import { kjvRows, kjvRowAt } from './wordmatch.js';
import { badges, placePhrase, stack, SCALE } from './othermath.js';

const tests = [], t = (sec, name, fn) => tests.push({ sec, name, fn });
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

t('Other notebooks', 'every notebook gets its own letter, and keeps it when another is added', () => {
  const a = [{ id: 'main', tr: 'BSB', name: 'My notes' }, { id: 'x', tr: 'BSB', name: '2026' }, { id: 'y', tr: 'NIV', name: 'My notes' }];
  const m = badges(a), m2 = badges([...a, { id: 'z', tr: 'NIV', name: 'New' }]);
  return m.main.l === 'B' && m.x.l === '2' && m.y.l === 'N' && new Set(Object.values(m2).map(x => x.l)).size === 4 && a.every(n => eq(m[n.id], m2[n.id]));
});
t('Other notebooks', 'a highlight is found in another wording only when most of its words are there', () => {
  const w = s => s.split(' '), kjv = w('The quick brown fox, he jumped over the lazy dogs and the fox slept');
  return eq(placePhrase(kjv, w('brown fox')), [2, 3]) && eq(placePhrase(kjv, w('the'), 11), [11, 11])
    && eq(placePhrase(kjv, w('brown fox jumps over the lazy dog')), [2, 9]) && placePhrase(kjv, w('red fox')) === null
    && placePhrase(kjv, w('a slow green turtle walked under the busy bridge')) === null && placePhrase([], w('the')) === null;
});
t('Other notebooks', 'margin notes stay beside their verse and only move down when they would cover each other', () => {
  const g = (y, t, b, s) => ({ y, t, b, s });
  return eq(stack([g(100, 0, 40, 100), g(200, 0, 40, 200)]), [100, 200])
    && eq(stack([g(100, 0, 100, 100), g(120, 0, 40, 220)]), [100, 100 + 100 * SCALE]) && eq(stack([g(100, 0, 100, 100), g(120, 0, 40, 120)]), [100, 120]);
});

// ---- helpers to make strokes
const pts = xy => xy.flatMap(([x, y]) => [x, y, 0.5]);
const stroke = (xy, extra = {}) => { const p = pts(xy); return { t: 'pen', c: '#222', w: 3, p, bb: bbox(p), z: 't', ...extra }; };
const zigzag = (x, y, w, h, turns, n = 80) => Array.from({ length: n }, (_, i) => {
  const f = i / (n - 1), leg = f * turns; const k = Math.floor(leg), r = leg - k;
  return [x + (k % 2 ? w * (1 - r) : w * r), y + f * h];
});
const line = (x0, y0, x1, y1, n = 30) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), y0 + (y1 - y0) * i / (n - 1)]);

// ---- layout
t('Page layout', 'page is 1080 units wide', () => PAGE_W === 1080);
t('Page layout', 'both columns fit on the page as shown', () => ZONE.m[1] <= 400 && ZONE.t[1] + 80 <= PAGE_W && SPLIT > ZONE.m[0] && SPLIT < ZONE.t[1]);
t('Page layout', 'left margin: text column shown 80 to the right', () => { const s = st.side; st.side = 'left'; const r = offX('m') === 0 && offX('t') === 80; st.side = s; return r; });
t('Page layout', 'right margin: margin shown at the right edge', () => { const s = st.side; st.side = 'right'; const r = offX('m') === 680 && offX('t') === -320; st.side = s; return r; });
t('Page layout', 'old items without a column get one from their middle', () => zoneOf({ bb: [10, 0, 100, 5] }) === 'm' && zoneOf({ bb: [400, 0, 600, 5] }) === 't' && zoneOf({ x: 380, w: 100 }) === 't');
t('Page layout', 'below the text is one full-width area that never shifts', () => { const s = st.side, pg = { textEnd: 500 }; let ok = zoneAt(pg, 50, 600) === 'x' && zoneAt(pg, 50, 400) !== 'x' && ZONE.x[1] <= PAGE_W; for (const sd of ['left', 'right']) { st.side = sd; ok = ok && offX('x') === 0; } st.side = s; return ok; });
t('Page layout', 'the column split on screen sits between margin and text', () => { const s = st.side; st.side = 'left'; const r = zoneAtScreen(410) === 'm' && zoneAtScreen(430) === 't'; st.side = s; return r; });

// ---- test site
t('Test site', 'the real site uses the real storage, the test site its own', () => {
  const k = 'ib.selftest'; let real = false;
  sessionStorage.setItem(k, '1');
  for (let i = 0; i < sessionStorage.length; i++) if (sessionStorage.key(i) === k) real = true;
  sessionStorage.removeItem(k);
  return real === !/-test\//i.test(location.pathname) && real === !window.SCRIBBLE_TEST;
});

// ---- KJV word study
t('KJV word study', 'KJV words sit on the right Greek words', async () => {
  const at = async (d, b, c, v) => (await (await fetch(`texts/${d}/${b}.json`)).json())[c - 1][v] || [];
  const rows = await at('words', 'JHN', 3, 16), ps = await at('wordsk', 'JHN', 3, 16), ks = kjvRows(rows, ps);
  const eng = id => ks.find(r => r[5] === id)[0];
  return ks.length === rows.length && eng('G25') === 'loved' && eng('G3439') === 'only begotten' && eng('G622') === 'should … perish' && rows[kjvRowAt(rows, ps, 5)][5] === 'G2889';
});
t('KJV word study', 'a verse only the KJV has still shows its words', async () => {
  const ps = (await (await fetch('texts/wordsk/ACT.json')).json())[7][37];
  return kjvRows([], ps).length === ps.length && kjvRowAt([], ps, 1) === 1;
});
t('KJV word study', 'Aramaic words have their numbers and order', async () => {
  const r = (await (await fetch('texts/words/DAN.json')).json())[1][5];
  return r[0][5] === 'H4430' && new Set(r.map(x => x[1])).size === r.length;
});

// ---- lettered cross-references
t('Cross-references', 'letters go with their words, strongest reference first, the rest without a letter', () => { const g = groupRefs([[0, 1, [2]], [3, 4, [0, 1]]], [['a', 9], ['b', 5], ['c', 3], ['d', 1]], 'He stayed there: “Out of Egypt.”'); return g.length === 3 && g[0].l === 'b' && g[0].phrase === 'Out of …' && g[1].l === 'a' && g[2].l === '' && eq(g[2].refs, [3]); });
t('Cross-references', 'a phrase is found again in another translation, or left out', () => { const A = 'and was there: “Out of Egypt I called my son.”'.split(' '), W = 'This was to fulfill: “Out of Egypt I have called my son.”'.split(' '); return findPhrase(W, A, 3, 5) === 4 && findPhrase(A, A, 3, 5) === 3 && findPhrase(['Nothing', 'here'], A, 3, 5) === -1; });

// Two devices that had the same page, each with its own change since.
const pg = (strokes = [], notes = [], texts = []) => ({ v: 2, strokes, texts, notes, updated: 1 });
const sync3 = (base, a, b, newer = true, key = 'JHN.3') => merge3(key, digest(key, JSON.parse(JSON.stringify(base))), a, JSON.parse(JSON.stringify(b)), newer);
const moved = (s, d) => ({ ...s, p: s.p.map((v, i) => i % 3 === 2 ? v : v + d), bb: s.bb.map(v => v + d) });
const nt = (t, o = {}) => ({ id: 'n1', x: 10, y: 10, z: 'm', a: { v: '2', y: 5 }, t, s: [], h: 400, ...o });
t('Sync merge', 'removed on one device, untouched on the other: stays removed', () => {
  const r = sync3(pg([A, Bs], [nt('x')], [{ x: 1, y: 2, w: 9, t: 'hi' }]), pg([A]), pg([A, Bs, C], [nt('x')], [{ x: 1, y: 2, w: 9, t: 'hi' }]));
  return r.v.strokes.length === 2 && !r.v.notes.length && !r.v.texts.length && !r.asks.length;
});
t('Sync merge', 'moved or recolored on one device: one copy, the changed one, both ways round', () => [moved(A, 50), { ...A, c: '#f00' }].every(n =>
  [sync3(pg([A]), pg([n]), pg([A, C])), sync3(pg([A]), pg([A, C]), pg([n]))].every(r => r.v.strokes.length === 2 && r.v.strokes.some(s => eq(s.p, n.p) && s.c === n.c) && !r.asks.length)));
t('Sync merge', 'the same ink moved on both: the newer is used and you are asked', () => {
  const a = moved(A, 50), b = moved(A, 90), r = sync3(pg([A, C]), pg([a, C]), pg([b, C]), false), q = r.asks[0];
  const pick = p => answer(r.v, q, p, 'z').rec.strokes.map(s => s.p[0]).sort().join(), xs = (...l) => l.map(s => s.p[0]).sort().join();
  return r.v.strokes.length === 2 && r.asks.length === 1 && pick('shown') === xs(b, C) && pick('other') === xs(a, C) && pick('both') === xs(a, b, C);
});
t('Sync merge', 'a note edited on one device: that edit; on both: you are asked', () => {
  const one = sync3(pg([], [nt('old')]), pg([], [nt('old')]), pg([], [nt('new')])), two = sync3(pg([], [nt('old')]), pg([], [nt('mine')]), pg([], [nt('theirs')]));
  return one.v.notes[0].t === 'new' && !one.asks.length && two.v.notes[0].t === 'mine' && two.asks[0].other.t === 'theirs' && answer(two.v, two.asks[0], 'both', 'z').rec.notes.length === 2;
});
t('Sync merge', 'a note moved on one and edited on the other: both changes, nothing to ask', () => {
  const r = sync3(pg([], [nt('old')]), pg([], [nt('old', { x: 99 })]), pg([], [nt('new')])); return r.v.notes[0].x === 99 && r.v.notes[0].t === 'new' && !r.asks.length;
});
t('Sync merge', 'deleted on one, edited on the other: the edited one stays', () => sync3(pg([], [nt('old')]), pg(), pg([], [nt('new')])).v.notes[0].t === 'new' && sync3(pg([], [nt('old')]), undefined, pg([], [nt('old')])).v === undefined);
t('Sync merge', 'text boxes without an id get the same one on every device', () => { const x = { x: 5, y: 6, w: 80, t: 'a' }; return withIds([x, x])[0].id === withIds([{ ...x }])[0].id && withIds([x, x])[1].id !== withIds([x, x])[0].id; });
t('Sync merge', 'removed bookmarks, tags and notebooks stay removed', () => {
  const k = { ribbons: [], colors: {} }, b1 = { b: 1, c: 1, v: 1 }, b2 = { b: 2, c: 1, v: 1 };
  return sync3({ ...k, bookmarks: [b1] }, { ...k, bookmarks: [] }, { ...k, bookmarks: [b1, b2] }, true, '_marks').v.bookmarks.length === 1
    && eq(sync3({ 'JHN.3.16': ['a', 'b'] }, { 'JHN.3.16': ['a'] }, { 'JHN.3.16': ['a', 'b', 'c'] }, true, '_tags').v, { 'JHN.3.16': ['a', 'c'] })
    && sync3([{ id: 'main' }, { id: 'x', used: 1 }], [{ id: 'main' }], [{ id: 'main' }, { id: 'x', used: 5 }], true, '_notebooks').v.length === 1;
});
t('Sync merge', 'a sermon edited in two places merges; the same part on both asks', () => {
  const s = (o = {}) => ({ id: 's', title: 'T', text: 'o', t: 'n', s: [], h: 9, updated: 1, ...o }), K = '_sermon/s';
  const r = sync3(s(), s({ title: 'A' }), s({ t: 'B' }), true, K), q = sync3(s(), s({ t: 'A' }), s({ t: 'B' }), false, K);
  return r.v.title === 'A' && r.v.t === 'B' && !r.asks.length && q.v.t === 'B' && q.asks[0].other.t === 'A';
});

t('Sync merge', 'saved layouts: added on both stay, deleted stays deleted', () => {
  const l = (id, at = 1) => ({ id, name: id, at });
  return eq(sync3([l('a'), l('b')], [l('a'), l('c')], [l('a', 5), l('b'), l('d')], true, '_layouts').v.map(x => x.id + x.at).sort(), ['a5', 'c1', 'd1']);
});
t('Device', 'a saved layout remembers the screen and nothing else', () => {
  const o = { 'ib.barHide': '["labels","lasso"]', 'ib.palette': 'left', 'ib.stW': '500', 'ib.key': 'secret', 'ib.theme': 'dark' }, at = x => k => x[k] ?? null;
  const now = { device: 'tablet', side: 'left', noMargin: false, study: true }, l = snapshot(at(o), now), d = diff(l, at({}));
  return inUse(l, at(o), now) && !inUse(l, at({}), now) && !('ib.key' in l.set) && !('ib.theme' in l.set) && l.set['ib.stStart'] === '1'
    && d.map(x => x[0]).join() === 'ib.barHide,ib.palette,ib.stW' && keysOf(l)['ib.density'] === null && inUse(l, at({ ...o, 'ib.barHide': '["lasso","labels"]', 'ib.autoHide': '0' }), now)
    && freeName('A', [{ name: 'a' }, { name: 'A 2' }]) === 'A 3';
});

// ---- pen button
t('Pen', 'the side button counts while hovering, and a plain touch still writes', () => {
  const ev = (type, buttons, pressure, timeStamp, button = type === 'pointerdown' ? 0 : -1) => ({ pointerType: 'pen', type, buttons, pressure, timeStamp, button });
  const was = { ...penState };
  Object.assign(penState, { hover: false, at: -1e9, down: false });
  const plain = !hoverButton(ev('pointermove', 0, 0, 10)) && !penButton(ev('pointerdown', 1, .3, 20)) && hoverButton(ev('pointermove', 1, 0, 30));
  penState.at = 1000;                                       // held until just before the touch, then long before it
  const soon = penButton(ev('pointerdown', 1, .3, 1050)) && !penButton(ev('pointerdown', 1, .3, 1500)) && penButton(ev('pointerdown', 2, .3, 5000));
  penState.down = true;
  const touching = !hoverButton(ev('pointermove', 1, 0, 40));  // a feather-light touch isn't the button
  Object.assign(penState, was);
  return plain && soon && touching;
});
t('Pen', 'an Android tablet that asks for desktop sites still counts as Android; Windows, Mac and a Linux computer do not', () => {
  const x = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0 Safari/537.36';
  return isAndroid('Mozilla/5.0 (Linux; Android 14)', 5) && isAndroid(x, 5) && !isAndroid(x, 0) && !isAndroid('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10) && !isAndroid('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5);
});
t('Pen', 'a double-click of the side button in the air counts once; single, slow or held clicks never', () => {
  const ev = (buttons, timeStamp) => ({ pointerType: 'pen', type: 'pointermove', buttons, pressure: 0, timeStamp }), was = { ...penState };
  let single = false;
  const run = (...times) => { Object.assign(penState, { down: false, pressed: -1, clicked: -1e9 }); return times.map(([a, b]) => { airClick(ev(1, a), single); return airClick(ev(0, b), single) ? 1 : 0; }).join(''); };
  const ok = run([100, 200]) === '0' && run([100, 200], [500, 600]) === '01' && run([100, 200], [500, 600], [900, 1000], [1200, 1300]) === '0101'
    && run([100, 200], [1500, 1600]) === '00' && run([100, 1200], [1300, 1400]) === '00';
  single = true; const one = run([100, 200], [500, 600]) === '11' && run([100, 1200]) === '0';     // the single-click setting
  Object.assign(penState, was);
  return ok && one;
});

// ---- Hebrew stress
t('Words', 'Hebrew stress comes from the chant marks, or is left out', () => {
  const say = (w, t) => { const r = hebSyllables(w.normalize('NFC'), t); return r.syl.map((x, i) => i === r.hit ? x.toUpperCase() : x).join('·'); };
  return say('בְּרֵאשִׁ֖ית', 'bə·rê·šîṯ') === 'bə·rê·ŠÎṮ' && say('הַשָּׁמַ֖יִם', 'haš·šā·ma·yim') === 'haš·šā·MA·yim' && say('הָאָֽרֶץ׃', 'hā·’ā·reṣ') === 'hā·’Ā·reṣ'
    && say('אֲשֶׁר֩', '’ă·šer') === '’ă·šer' && say('יְהוָ֥ה', 'Yah·weh') === 'Yah·WEH' && say('עַל־', '‘al-') === '‘al-';
});

// ---- device modes and the highlighter's word snap
t('Device', 'mouse = computer, small touch screen = phone (also sideways), big touch screen = tablet', () => pickDevice({ short: 900, fine: true, hover: true }) === 'computer' && pickDevice({ short: 390, fine: false, hover: false }) === 'phone' && pickDevice({ short: 800, fine: false, hover: false }) === 'tablet' && pickDevice({ short: 1200, fine: true, hover: false }) === 'tablet');
t('Device', 'simpler start: only where nothing is saved yet; phones start in View, computers with Study closed', () => {
  const at = (o, d) => simpleStart(k => o[k] ?? null, d), ph = at({}, 'phone'), pc = at({}, 'computer'), tb = at({}, 'tablet');
  return ['ib.tour', 'ib.pos', 'ib.prefs', 'ib.device'].every(k => at({ [k]: '1' }, 'tablet') === null) && ph['ib.viewOnly'] === '1' && pc['ib.stShut'] === '1' && !tb['ib.viewOnly'] && !tb['ib.stShut'] && tb['ib.barHide'] === JSON.stringify(SIMPLE);
});
t('Device', 'starting layouts: the simple ones match a new device; buttons, docked side and labels are kept right', () => {
  const at = o => k => o[k] ?? null, P = id => PRESETS.find(p => p.id === id), on = (id, o, m = false) => presetOn(P(id), at(o), m);
  const like = (id, d) => { const a = presetKeys(P(id), at({})), b = simpleStart(at({}), d); return Object.keys(b).every(k => a[k] === b[k]); };
  const ts = presetKeys(P('tablet-study'), at({ 'ib.palette': 'right', 'ib.barHide': '["labels","lasso"]', 'ib.simple': '1' }));
  return like('phone', 'phone') && like('tablet-simple', 'tablet') && like('computer-simple', 'computer') && ts['ib.palette'] === 'right' && ts['ib.barHide'] === '["labels"]' && ts['ib.simple'] === null && ts['ib.stShut'] === null
    && PRESETS.every(p => on(p.id, presetKeys(p, at({})), p.noMargin)) && !on('tablet-study', presetKeys(P('tablet-simple'), at({}))) && !on('tablet-simple', { ...presetKeys(P('tablet-simple'), at({})), 'ib.barAdd': '["read"]' });
});
const WORDS = [[100, 140], [150, 200], [210, 260], [270, 300]];
t('Highlighters', 'phone word snap: ends go out to whole words', () => eq(snapSpan(WORDS, 160, 230), [150, 260]) && eq(snapSpan(WORDS, 155, 158), [150, 200]));
t('Highlighters', 'word snap with a pen: barely touching a word leaves it out', () => eq(snapSpan(WORDS, 160, 213, 5), [150, 200]) && eq(snapSpan(WORDS, 160, 230, 5), [150, 260]) && eq(snapSpan(WORDS, 197, 255, 5), [210, 260]) && eq(snapSpan(WORDS, 213, 160, 5), [200, 150]) && eq(snapSpan(WORDS, 155, 158, 5), [150, 200]));
t('Highlighters', 'phone word snap: right-to-left and between words', () => eq(snapSpan(WORDS, 240, 120), [260, 100]) && eq(snapSpan(WORDS, 207, 267), [210, 300]) && eq(snapSpan([], 5, 9), [5, 9]));
t('Highlighters', 'color reaches a quarter of the width past the pen (older strokes keep their ends)', () => { const p = [100, 50, .5, 200, 50, .5], xs = f => strokeD({ t: 'hl', w: 24, p, f }).match(/-?[\d.]+/g).map(Number); const n = xs(2), o = xs(1); return n[0] === 94 && n[n.length - 2] === 206 && o[0] === 100 && o[o.length - 2] === 200; });
t('Highlighters', 'a tap or slip of the highlighter is dropped, a one-letter word is kept', () => tinyHl({ t: 'hl', p: [100, 50, .5, 103, 50, .5] }) && !tinyHl({ t: 'hl', p: [100, 50, .5, 108, 50, .5] }) && !tinyHl({ t: 'pen', p: [100, 50, .5] }));

// ---- dark mode colors keep their hue (pink used to turn orange)
const hueOf = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return ((h * 60) + 360) % 360; };
t('Highlighters', 'evened colors are equally light (light and dark pages)', () => { const k = st.dark, e = localStorage.getItem('ib.hlEven'); localStorage.removeItem('ib.hlEven'); clearInkColors(); try { return [false, true].every(d => { st.dark = d; const L = DEFAULT_HL.map(c => lstar(inkColor(c, true))); return Math.max(...L) - Math.min(...L) < 1.5; }); } finally { st.dark = k; if (e != null) localStorage.setItem('ib.hlEven', e); clearInkColors(); } });
t('Dark mode', 'pink pen and highlighter stay pink', () => { const k = st.dark; st.dark = true; try { return ['#d6336c', '#ffb0cf'].every((c, i) => { const o = inkColor(c, i === 1); const dh = Math.abs(hueOf(o) - hueOf(c)); return Math.min(dh, 360 - dh) < 20; }); } finally { st.dark = k; } });

// ---- scribble out
t('Scribble out', 'a tight scribble counts', () => hasScribble(pts(zigzag(500, 300, 40, 20, 8))));
t('Scribble out', 'a plain line doesn\'t', () => !hasScribble(pts(line(400, 300, 700, 310))));
t('Scribble out', 'a loose 4-turn zigzag doesn\'t (written "m", "w")', () => !hasScribble(pts(zigzag(500, 300, 40, 30, 4))));
t('Scribble out', 'a scribble followed by a long line still counts', () => hasScribble(pts([...zigzag(500, 300, 40, 20, 8), ...line(540, 320, 900, 330)])));
t('Scribble out', '5 passes on top of one another count', () => hasScribble(pts(zigzag(500, 300, 60, 10, 5))));
t('Scribble out', '4 passes don\'t', () => !hasScribble(pts(zigzag(500, 300, 60, 10, 4))));
// Joined handwriting: cursive "above" (loops, a tall b, joining strokes) erased itself under the old
// 5-turn rule. Its passes move along instead of stacking, so it must not count, at any size.
const ABOVE = [[10,-20],[0,-18],[-4,-10],[0,0],[10,-4],[12,-20],[12,0],[18,-2],[28,-50],[24,-52],[22,-45],[22,0],[30,-5],[34,-15],[28,-20],[22,-14],[36,-18],[44,-20],[50,-12],[46,-2],[38,-4],[38,-16],[46,-20],[52,-18],[56,-20],[62,0],[70,-20],[76,-10],[84,-14],[80,-20],[74,-14],[76,-2],[88,-4]];
const above = sc => ABOVE.slice(1).flatMap(([x, y], i) => Array.from({ length: 6 }, (_, t) => { const [px, py] = ABOVE[i], f = t / 6; return [400 + sc * (px + (x - px) * f), 300 + sc * (py + (y - py) * f)]; }));
t('Scribble out', 'joined handwriting ("above") doesn\'t', () => [0.6, 1, 1.5, 2.5].every(sc => !hasScribble(pts(above(sc)))));
t('Scribble out', 'careful: a line then a scribble doesn\'t (must start the stroke)', () => !hasScribble(pts([...line(200, 300, 480, 300), ...zigzag(500, 300, 40, 20, 8)])));
t('Scribble out', 'easy: a line then a scribble counts', () => hasScribble(pts([...line(200, 300, 480, 300), ...zigzag(500, 300, 40, 20, 8)]), 'loose'));
t('Scribble out', 'tiny dots don\'t', () => !hasScribble(pts(zigzag(500, 300, 3, 3, 8))));
// What a scribble erases: only ink it goes over several times.
const M5 = (x, y, h = 30, w = 12) => [[0, 0], [0, h], [w * .15, h * .35], [w * .5, 0], [w * .9, h * .25], [w, h], [w * 1.15, h * .35], [w * 1.5, 0], [w * 1.9, h * .25], [w * 2, h]]
  .flatMap(([a, b], i, P) => i ? Array.from({ length: 6 }, (_, k) => [x + P[i - 1][0] + (a - P[i - 1][0]) * (k + 1) / 6, y + P[i - 1][1] + (b - P[i - 1][1]) * (k + 1) / 6]) : [[x, y]]);
const gone = (xy, ...o) => scribbleHits(stroke(xy), o.map(s => ({ o: s, dx: 0, dy: 0 }))).map(h => o.indexOf(h.o)).join();
const word = stroke(line(505, 290, 535, 330)), hlUnder = stroke(line(450, 310, 650, 310), { t: 'hl', w: 24 }), ZZ = zigzag(500, 300, 40, 20, 8);
t('Scribble out', 'ink under the scribble goes, the letter next to it and the highlight stay', () => gone(ZZ, word, stroke(line(542, 290, 542, 330)), stroke(line(538, 300, 560, 320)), hlUnder) === '0');
t('Scribble out', 'a written "m" erases nothing beside it or crossing it once, nor a highlight', () => hasScribble(pts(M5(500, 300))) && gone(M5(500, 300), stroke(line(497, 295, 497, 335)), stroke(line(490, 299, 530, 299)), hlUnder) === '');
t('Scribble out', 'a tight scribble over only a highlight erases it', () => gone(ZZ, hlUnder) === '0');
t('Scribble out', 'then a long line erases what it crosses; a line from writing erases nothing', () => { const far = stroke(line(700, 290, 700, 350)), tail = line(540, 320, 900, 330); return gone([...ZZ, ...tail], word, far) === '0,1' && gone([...ZZ, ...tail], far) === ''; });
t('Scribble out', 'up-and-down strokes across a whole word erase it', () => gone(zigzag(0, 0, 30, 90, 16, 200).map(([x, y]) => [500 + y, 300 + x]), stroke(line(500, 312, 590, 318)), stroke(line(520, 305, 530, 325))) === '0,1');
t('Scribble out', 'a dot under the scribble goes too', () => gone(ZZ, word, stroke([[520, 310], [521, 311]])) === '0,1');
t('Eraser', 'distance to a segment', () => Math.abs(segDist(5, 5, 0, 0, 10, 0) - 5) < 1e-9 && Math.abs(segDist(15, 0, 0, 0, 10, 0) - 5) < 1e-9);
t('Eraser', 'path length', () => Math.abs(pathLength(pts([[0, 0], [3, 4], [3, 10]])) - 11) < 1e-9);

// ---- sync merge
const mergeRecords = (k, a, b) => { const r = merge3(k, null, a, b); return r && r.v; };   // without a base: a first sign-in
const A = stroke(line(400, 100, 600, 100)), Bs = stroke(line(400, 200, 600, 200)), C = stroke(line(400, 300, 600, 300));
t('Sync merge', 'a chapter edited on two devices keeps both sets of ink', () => {
  const m = mergeRecords('JHN.3', { v: 2, strokes: [A, Bs], texts: [], notes: [], updated: 5 }, { v: 2, strokes: [A, C], texts: [], notes: [], updated: 9 });
  return m.strokes.length === 3 && m.updated === 9;
});
t('Sync merge', 'the same stroke isn\'t doubled', () => mergeRecords('JHN.3', { strokes: [A], texts: [], notes: [] }, { strokes: [A], texts: [], notes: [] }).strokes.length === 1);
t('Sync merge', 'sticky notes merge by id; this device\'s copy wins', () => {
  const m = mergeRecords('JHN.3', { strokes: [], texts: [], notes: [{ id: 'a', t: 'mine' }] }, { strokes: [], texts: [], notes: [{ id: 'a', t: 'theirs' }, { id: 'b', t: 'other' }] });
  return m.notes.length === 2 && m.notes.find(n => n.id === 'a').t === 'mine';
});
t('Sync merge', 'notebooks from both devices are kept', () => {
  const m = mergeRecords('_notebooks', [{ id: 'main', tr: 'bsb' }, { id: 'x', tr: 'niv' }], [{ id: 'main', tr: 'bsb' }, { id: 'y', tr: 'esv' }]);
  return eq(m.map(n => n.id).sort(), ['main', 'x', 'y']);
});
t('Sync merge', 'bookmarks from both devices are kept', () => {
  const m = mergeRecords('_marks', { bookmarks: [{ b: 42, c: 2, v: 3 }], ribbons: [], colors: {} }, { bookmarks: [{ b: 0, c: 0, v: 1 }], ribbons: [], colors: {} });
  return m.bookmarks.length === 2;
});
t('Sync merge', 'one side missing: the other is used', () => eq(mergeRecords('JHN.3', undefined, { strokes: [A] }), { strokes: [A] }));
t('Sync merge', 'other records: no merge (newest wins)', () => mergeRecords('_plans', [1], [2]) === null);

// ---- offline files and start-up (async)
const asyncTests = [
  ['Offline files', 'every file the offline copy needs is on the server (and not empty)', async () => {
    const src = await (await fetch('sw.js', { cache: 'no-store' })).text();
    const files = JSON.parse(src.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
    const bad = [];
    await Promise.all(files.map(async f => { const r = await fetch(f, { cache: 'no-store' }); if (!r.ok || !(await r.blob()).size) bad.push(f); }));
    if (bad.length) throw new Error('missing or empty: ' + bad.join(', '));
    return true;
  }],
  ['Offline files', 'fingerprints in sw.js match the files (run release.py before pushing)', async () => {
    const src = await (await fetch('sw.js', { cache: 'no-store' })).text();
    const sums = JSON.parse(src.match(/const SUMS = (\{[^}]*\});/)[1]), bad = [];
    await Promise.all(Object.entries(sums).map(async ([f, want]) => {
      const b = new Uint8Array(await (await fetch(f, { cache: 'no-store' })).arrayBuffer()).filter(x => x !== 13);
      const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
      if (got !== want) bad.push(f);
    }));
    if (bad.length || Object.keys(sums).length < 40) throw new Error('out of date: ' + bad.join(', '));
    return true;
  }],
  ['Word definitions', 'the lexicon has ἀγάπη (G26) and אָהֵב (H157)', async () => {
    const g = (await (await fetch('texts/lex/G0.json')).json()).G26, h = (await (await fetch('texts/lex/H1.json')).json()).H157;
    return g && g[0] === 'love' && h && /love/.test(h[0]);
  }],
  ['Word definitions', 'the Septuagint word data has Genesis 1:1 (ἐν ἀρχῇ…)', async () => {
    const g = await (await fetch('texts/lxxwords/GEN.json')).json();
    return g[0]['1'][1][2] === 'ἀρχῇ' && g[0]['1'][1][5] === 'G746';
  }],
  ['Olive Tree import', 'reads quoted CSV and Olive Tree references (Psalms, Song of Songs, "Jude 21")', async () => {
    const { parseCsv, parseRef } = await import('./otparse.js');
    const rows = parseCsv('﻿a,b\r\n"x, ""y""\nz",2\n');
    const r = (s, code, c, v) => { const x = parseRef(s); return x && window.BIBLE.books[x.b].code === code && x.c === c && x.v === v; };
    return eq(rows, [{ a: 'x, "y"\nz', b: '2' }]) && r('Psalms:23:1', 'PSA', 22, 1) && r('Song of Songs:2:15', 'SNG', 1, 15) && r('Jude 21', 'JUD', 0, 21) && r('2 John 6', '2JN', 0, 6) && parseRef('Genesis:220') === null;
  }],
  ['Commentary', 'favorites sync: the newest list wins, and older data without one is fine', async () => {
    const m = (a, b) => (mergeRecords('_marks', { bookmarks: [], ribbons: [], colors: {}, ...a }, { bookmarks: [], ribbons: [], colors: {}, ...b }).commFavs || {}).ids;
    const o = { commFavs: { ids: ['tyndale'], at: 1 } }, n = { commFavs: { ids: [], at: 2 } };
    return m(o, n).length === 0 && m(n, o).length === 0 && m(o, {})[0] === 'tyndale' && m({}, o)[0] === 'tyndale' && m({}, {}) === undefined;
  }],
  ['Commentary', 'a whole-commentary download is filed under the right chapters', async () => {
    const { booksOf } = await import('./commoffline.js'), v = (n, ...t) => ({ type: 'verse', number: n, content: t });
    return eq(booksOf({ books: [{ id: 'JUD', chapters: [{ chapter: { number: 3, content: [v(2, 'a\r', { text: 'b' }), v(4, ' ')] } }, { chapter: { number: 1, introduction: ' hi ', content: [] } }] }, { id: 'OBA', chapters: [] }] }),
      { JUD: [{ v: {}, i: 'hi' }, null, { v: { 2: 'ab' } }] });
  }],
  ['Words', 'the word is marked in another translation, whatever its ending, and never inside another word', async () => {
    const { markLike } = await import('./wordmatch.js'), m = (t, e) => (/<mark>(.*?)<\/mark>/.exec(markLike(t, e)) || [])[1];
    return m('For God so loved the world', 'love') === 'loved' && m('He is loving to all', 'loved') === 'loving' && m('a glove of leather', 'love') === undefined && m('He went to them', 'he') === undefined && m('the LORD’s people', 'people') === 'people' && markLike('a <b', 'x') === 'a &lt;b';
  }],
  ['Translations', 'hidden ones sync (newest wins), leave the lists, and can be kept where in use', async () => {
    const { marks } = await import('./marks.js'), T = await import('./translations.js'), was = marks.trHide;
    const m = (a, b) => (mergeRecords('_marks', { bookmarks: [], ribbons: [], colors: {}, ...a }, { bookmarks: [], ribbons: [], colors: {}, ...b }).trHide || {}).ids, o = { trHide: { ids: ['ylt'], at: 1 } }, n = { trHide: { ids: [], at: 2 } };
    marks.trHide = { ids: ['bsb', 'ylt', 'gnv'], at: 1 };
    const ids = T.shownTranslations('gnv').map(t => t.id); marks.trHide = was;
    return m(o, n).length === 0 && m(n, o).length === 0 && m({}, o)[0] === 'ylt' && m({}, {}) === undefined && ids.includes('bsb') && ids.includes('gnv') && !ids.includes('ylt') && T.trById('ylt').id === 'ylt';
  }],
  ['Commentary', "Calvin's Latin is left out; his English, footnotes and quotations stay", async () => {
    const { withoutLatin } = await import('./latin.js'), en = ['Ephesians 2:4-7', '4. But God, who is rich in mercy, for his great love wherewith he loved us,', '16. Rejoice evermore.', '1. Let brotherly love continue.'];
    const la = ['4. Deus autem, qui dives est in misericordia, propter multam suam dilectionem, qua nos dilexit,', '16. Semper gaudete.', '1. Fraterna charitas maneat.'];
    const rest = ['4. But God, who is rich in mercy. Now follows the second member.', '"Regum timendorum in proprios greges"', 'Amos 1:3-5', 'Footnotes:', '4. Deus autem qui dives est.'];
    return withoutLatin([en[0], en[1], la[0], en[2], la[1], en[3], la[2], ...rest].join('\n\n')) === [...en, ...rest].join('\n\n');
  }],
  ['Commentary', 'Calvin and Luther are split by verse, with nothing lost', async () => {
    const { splitNote } = await import('./versesplit.js');
    const a = splitNote('calvin', ['Ephesians 2:4-7', '4. But God, who is rich in mercy,', '5. Even when we were dead in sins,', '6. And hath raised us up together,', '7. That in the ages to come he might shew',
      'Paul now turns to grace.', '4. But God, who is rich. [1] Now follows.', 'More on mercy.', '5. Even when we were dead. These words.', '7. That in the ages to come. The cause.', 'Footnotes:', '[1] A note.'].join('\n\n'), 4, 7, 'Ephesians');
    const m = splitNote('calvin', ['Mark 2:4-5', 'Matthew 9:2', 'Mark 2:4-5', '2. And Jesus seeing their faith, said to the paralytic, Son, be of good courage', '4. And when they could not come nigh, they uncovered the roof', '5. And when Jesus saw their faith, he said to the paralytic, Son, thy sins',
      'Matthew 9:2. And when Jesus saw their faith. It is God alone.', 'Mark 2:4. They uncovered the roof. A flat one.'].join('\n\n'), 4, 5, 'Mark');
    const l = splitNote('luther', 'Sermon\nV.12. “We are debtors.”\n4 Because we have been redeemed\nV.13. “For if ye live.”\n5 Here judgment', 12, 17, 'Romans');
    return a.whole === 'Paul now turns to grace.' && a.parts.map(p => `${p.v}-${p.end}:${p.quote.length}:${p.notes.length}`).join() === '4-4:1:1,5-6:2:0,7-7:1:0' && a.parts[0].text.endsWith('More on mercy.')
      && m.parts.map(p => p.v + p.ref).join() === '5Matthew 9:2,4' && l.whole === 'Sermon' && l.parts.map(p => p.v).join() === '12,13'
      && splitNote('calvin', 'Jeremiah 1:4-5\n\n4. Then the word came\n\n5. Before I formed thee\n\nHere Jeremiah explains', 4, 5, 'Jeremiah') === null;
  }],
  ['Commentary', 'finds who comments on a verse: exact notes, passage notes and the nearest one', async () => {
    const { noteFor, COMMENTARIES, KINDS } = await import('./commlist.js'), l = [1, 90, 14, 300, 20, 10];
    const a = noteFor(l, 16), b = noteFor(l, 16, 'passage'), c = noteFor(l, 14, 'spot');
    return a.near && a.from === 14 && !b.near && b.from === 14 && b.to === 19 && !c.near && c.words === 300 && noteFor([], 3) === null
      && COMMENTARIES.every(x => KINDS[x.kind] && x.view && x.style && x.covers && x.good && x.mind);
  }],
  ['Footnotes', 'every passage in a note is linked, in each Bible\'s way of writing it', async () => {
    const { linkNote, refsIn } = await import('./noterefs.js'), r = (h, b = 39, c = 3) => refsIn(linkNote(h, { b, c })).join(' ');
    return r('Deut. 8:3') === '4.8.3' && r('Psalm 91:11,12') === '18.91.11 18.91.12' && r('Isa 9:1-2 (Greek version).') === '22.9.1-22.9.2'
      && r('See 1 Sam. 3:4; 5:6 and 2 Kings 1:2') === '8.3.4 8.5.6 11.1.2' && r('also in verses 21 and 35.') === '39.4.21 39.4.35' && r('also in 1:11.') === '39.1.11'
      && r('Cited in <a class="lref" data-r="43.3.25">Acts 3:25</a>; here') === '43.3.25' && r('Jude 14') === '64.1.14' && r('Psalms 32, 42') === '18.32.0 18.42.0'
      && r('1,000 talents is 37.7 tons') === '' && r('Or 3 men; Hebrew 10 cubits') === '' && r('See 2 or 3 of them') === '';
  }],
  ['Footnotes', 'reference notes go to Cross-refs, notes about wording stay in Parallel', async () => {
    const { linkNote, isRefNote, connects, covers } = await import('./noterefs.js'), t = h => isRefNote(linkNote(h, { b: 39, c: 3 }));
    return ['Deut. 8:3', 'Cited in Acts 3:25; here and in verse 14', 'Isa 9:1-2 (Greek version).', 'See Hosea 2:23.'].every(t)
      && !['Or <i>rest</i>', 'LXX (see also Genesis 10:3); Hebrew <i>Riphath</i>', 'Some manuscripts include the words of Luke 19:10.', 'That is, wise men', 'LXX; see Genesis 5:3'].some(t)
      && connects(linkNote('Or <i>to play</i>; cited in 1 Corinthians 10:7', { b: 1, c: 31 })).join() === '45.10.7' && !connects(linkNote('LXX; see Genesis 5:3', { b: 1, c: 31 })).length
      && connects(linkNote('Psalm 91:11,12', { b: 39, c: 3 })).join() === '18.91.11-18.91.12' && covers('18.91.11-18.91.12', '18.91.12') && !covers('18.91.11', '18.91.12');
  }],
  ['Footnotes', 'online Bibles: notes are split off and the verse text is the same without them', async () => {
    const { parseYv, parseApi, parseEsv } = await import('./notehtml.js'), J = JSON.stringify;
    const yv = n => `<div class="p"><span class="yv-v" v="1"></span><span class="yv-vlbl">1</span>One <span class="wj">two${n ? '<span class="yv-n f"><span class="fr">3:1 </span><span class="ft">Or </span><span class="fqa">deux</span></span>' : ''} three.</span></div><div class="q1"><span class="yv-v" v="2"></span><span class="yv-vlbl">2</span>Four</div>`;
    const ab = `<p class="p"><span data-number="1" class="v">1</span>One<span class="f"><span class="fr">3:1 </span><span class="ft">Or uno</span></span><span class="sup">,</span><span class="f"><span class="fr">3:1 </span><span class="ft"><span class="xt">Gn 1:1</span>; <span class="xt">Ps 2</span></span></span> <span class="nd">Lord</span> two </p><p class="q1"><span data-number="2" class="v">2</span>Four</p>`;
    const esv = n => `  [1] One${n ? '(1)' : ''} two. [2] Four${n ? '(2)' : ''}\n\n` + (n ? 'Footnotes\n\n(1) 3:1 Or *uno*\n\n(2) 3:2 Greek <x>\n' : '');
    const a = parseYv(yv(1)), b = parseApi(ab), c = parseEsv(esv(1));
    return J(a.verses) === J(parseYv(yv(0)).verses) && J(a.notes) === J({ 1: ['Or <i>deux</i>'] })
      && J(b.verses) === J(parseApi('[1] One LORD two [2] Four').verses) && J(b.notes) === J({ 1: ['Or uno'] })
      && J(c.verses) === J(parseEsv(esv(0)).verses) && J(c.notes) === J({ 1: ['Or <i>uno</i>'], 2: ['Greek &lt;x&gt;'] });
  }],
  ['Study', 'follows the middle of the screen, sliding to the edge at the start and end of the Bible', async () => {
    const { readLine } = await import('./readline.js');
    return readLine(5000, 800, 20000) === 400 && readLine(0, 800, 20000) === 100 && readLine(150, 800, 20000) === 250 && readLine(20000, 800, 20000) === 700;
  }],
  ['Lasso', 'a loop that leaves over one side and comes back over another goes around the corner', async () => {
    const { edgeOf, around } = await import('./geometry.js');
    return edgeOf(990, 300, 1000, 800) === 'right' && edgeOf(500, -4, 1000, 800) === 'top' && edgeOf(500, 400, 1000, 800) === null
      && eq(around({ side: 'right', x: 990, y: 700 }, { side: 'bottom', x: 800, y: 795 }, 1000, 800), [[1060, 700], [1060, 860], [800, 860]])
      && eq(around({ side: 'left', x: 5, y: 100 }, { side: 'left', x: 9, y: 400 }, 1000, 800), [[-60, 100], [-60, 400]]);
  }],
  ['Pen', 'a pen that reports high pressure is matched to the model pen', async () => {
    const { profile, correction } = await import('./penmath.js');
    const soft = Array.from({ length: 101 }, (_, i) => 0.2 + i * 0.003), hard = soft.map(p => 0.6 + p * 0.7);   // same hand, two pens
    const q = profile(hard), m = profile(soft), f = correction(q, m), at = [0.1, 0.5, 0.9].map(k => f(hard[Math.round(k * 100)]));
    let up = true; for (let p = 0.01; p <= 1; p += 0.01) up = up && f(p) >= f(p - 0.01) - 1e-9 && f(p) <= 1;
    const flat = correction([1, 1, 1], m), same = correction(m, m);
    return up && at.every((v, i) => Math.abs(v - m[i]) < 0.01) && Math.abs(flat(1) - m[1]) < 0.01 && Math.abs(same(m[1]) - m[1]) < 1e-9;
  }],
  ['Tags', 'a sorting file replaces only the old tags it names, and leaves verses you changed since', async () => {
    const { sortTags } = await import('./tags.js');
    const have = { 'JHN.3.16': ['faith', 'mine'], 'ROM.8.28': ['new'], 'GEN.1.1': ['old'] };
    const r = sortTags(have, { verses: { 'JHN.3.16': { from: ['faith'], to: ['grace'] }, 'ROM.8.28': { from: ['trials'], to: ['x'] }, 'GEN.1.1': { from: ['old'], to: [] }, 'LUK.5.6': { to: ['miracles'] }, 'BAD.1.1': { to: ['x'] } } });
    return eq(r, { tags: { 'JHN.3.16': ['grace', 'mine'], 'ROM.8.28': ['new'], 'LUK.5.6': ['miracles'] }, changed: 3, left: 1 });
  }],
  ['Ink search', 'two written lines are grouped as two lines, an underline is left out', async () => {
    const { lineGroups } = await import('./handwriting.js');
    const word = (x, y) => Array.from({ length: 6 }, (_, i) => ({ t: 'pen', z: 'm', p: [x + i * 12, y, .5, x + i * 12 + 8, y + 20, .5, x + i * 12 + 10, y + 5, .5, x + i * 12 + 4, y + 18, .5], bb: [x + i * 12, y, x + i * 12 + 10, y + 20] }));
    const strokes = [...word(20, 100), ...word(110, 102), ...word(20, 160), { t: 'pen', z: 'm', p: [20, 190, .5, 200, 191, .5], bb: [20, 190, 200, 191] }];
    const g = lineGroups(strokes);
    return g.length === 2 && g[0].strokes.length + g[1].strokes.length === 18;
  }],
  ['Offline Bibles', 'a copy counts 30 days from when API.Bible sent it, and is renewed before that', async () => {
    const { expired, LIFE, RENEW, OFFLINE } = await import('./offline.js'), now = Date.now(), d = 864e5;
    return LIFE === 30 * d && RENEW < LIFE - 5 * d && !expired(now - 29 * d, now) && expired(now - 30 * d, now) && expired(0, now) && expired(NaN, now) && Object.keys(OFFLINE).join() === 'niv,csb,nkjv';
  }],
  ['Intro tour', 'every tour step points at something in the app (index.html)', async () => {
    const { STEPS, HOWTO } = await import('./tour.js');
    const doc = new DOMParser().parseFromString(await (await fetch('index.html', { cache: 'no-store' })).text(), 'text/html');
    const miss = [...HOWTO, ...STEPS].flatMap(s => s.sel || []).filter(sel => !doc.querySelector(sel));
    if (miss.length) throw new Error('missing: ' + miss.join(', '));
    return [HOWTO, STEPS].every(t => t[0].first && t.at(-1).last);
  }],
  ['Start-up', 'the app starts and shows a chapter (no errors)', () => new Promise((res, rej) => {
    const f = document.createElement('iframe'), errs = [];
    const hook = () => { try { f.contentWindow.addEventListener('error', e => errs.push(e.message)); f.contentWindow.addEventListener('unhandledrejection', e => errs.push(String(e.reason))); } catch {} };
    f.src = './?selftest=1'; document.body.append(f); hook(); f.addEventListener('load', hook);
    const t0 = Date.now(), iv = setInterval(() => {
      const d = f.contentDocument, ok = d && d.querySelector('.page .text .v, .page .text sup, .page .text p');
      if (errs.length || ok || Date.now() - t0 > 15000) {
        clearInterval(iv); f.remove();
        if (errs.length) rej(new Error(errs[0])); else if (!ok) rej(new Error('no chapter appeared within 15 s')); else res(true);
      }
    }, 200);
  })],
];

// ---- run
const out = document.getElementById('out'), sum = document.getElementById('sum');
const results = [];
for (const x of tests) { let ok = false, why = ''; try { ok = !!x.fn(); } catch (e) { why = e.message; } results.push({ ...x, ok, why }); }
for (const [sec, name, fn] of asyncTests) { let ok = false, why = ''; try { ok = !!(await fn()); } catch (e) { why = e.message; } results.push({ sec, name, ok, why }); }
let html = '', sec = '';
for (const r of results) {
  if (r.sec !== sec) { html += `${sec ? '</ul>' : ''}<h2>${r.sec}</h2><ul>`; sec = r.sec; }
  html += `<li class="${r.ok ? 'ok' : 'bad'}">${r.name}${r.why ? ` <span class="fine">(${r.why.replace(/</g, '&lt;')})</span>` : ''}</li>`;
}
out.innerHTML = html + '</ul>';
const bad = results.filter(r => !r.ok).length;
sum.className = 'sum ' + (bad ? 'bad' : 'ok');
sum.textContent = bad ? `${bad} of ${results.length} checks failed` : `All ${results.length} checks passed`;
window.selftest = { passed: results.length - bad, failed: bad, results };
