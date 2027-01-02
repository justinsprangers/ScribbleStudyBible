// "Which one do you want to keep?": things two devices changed differently before they synced (asks.js). A button in the
// top bar shows how many wait, and the window opens by itself when the app starts. Until you pick, the newer version is in
// use and the other one is kept aside. What you don't keep goes to My Stuff → Trash.
import { $, B, st, esc, on, show, toast, refName, offX, zoneOf, inkColor } from './core.js';
import { getMeta, putMeta, getPrefix, loadRecord, saveRecord } from './store.js';
import { strokeHash } from './merge.js';
import { ASK, answer, answered, withAsks, device } from './asks.js';
import { toTrash } from './trash.js';
import { makePath } from './geometry.js';
import { saveAll, reload, open, pages } from './viewer.js';
import { nbById } from './notebooks.js';
import { loadSermons } from './sermons.js';

const pill = document.createElement('button');
pill.id = 'askPill'; pill.hidden = true; $('#bar').prepend(pill);
const win = document.createElement('div');
win.id = 'review'; win.className = 'modal'; win.hidden = true; win.setAttribute('role', 'dialog'); win.setAttribute('aria-modal', 'true'); win.setAttribute('aria-labelledby', 'rvTitle');
win.innerHTML = '<div class="sheet"><div class="dhead"><b id="rvTitle">Which one do you want to keep?</b><button class="close" aria-label="Close">✕</button></div><div id="rvBody"></div></div>';
document.body.append(win);
win.querySelector('.close').onclick = () => show('review', false);

let list = [];                                                 // [{key, item}], in the order they came
async function load() {
  const recs = ((await getPrefix(ASK)) || []).filter(r => r && r.items);
  list = recs.flatMap(r => r.items.map(item => ({ key: r.k, item })));
  pill.hidden = !list.length;
  pill.textContent = `⇄ ${list.length}`;
  pill.title = `${list.length} change${list.length === 1 ? '' : 's'} made on two devices: pick which to keep`;
  pill.setAttribute('aria-label', pill.title);
  if (!win.hidden) list.length ? render() : show('review', false);
}
pill.onclick = () => { show('review'); render(); };

const when = t => { const d = new Date(t), now = new Date(), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === now.toDateString() ? `today ${time}` : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`; };
const WHAT = { ink: 'Writing', text: 'Text box', note: 'Sticky note', img: 'Picture', sermon: 'Sermon' };
const DIFF = { place: 'position', color: 'color or size' };
const placeOf = key => {
  const [nb, k] = key.includes('/') ? key.split('/') : ['main', key], [code, c] = k.split('.'), b = B.findIndex(x => x.code === code);
  return { nb, b, c: +c - 1, name: b < 0 ? key : refName(b, +c - 1) };
};
const verseOf = x => x && x.vs ? x.vs[0] : x && x.a ? +x.a.v : 0;

// Ink drawn on its own, with the writing around it faint, in the same frame for both versions so a move shows.
function inkSvg(strokes, around, frame) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), dx = s => offX(zoneOf(s));
  svg.setAttribute('viewBox', frame.join(' '));
  const add = (s, faint) => { const p = makePath(s); p.setAttribute('transform', `translate(${dx(s)} 0)`); if (faint) p.style.opacity = .18; svg.append(p); };
  around.forEach(s => add(s, true)); strokes.forEach(s => add(s));
  return svg;
}
function frameOf(strokes) {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of strokes) { const x = offX(zoneOf(s)); a = Math.min(a, s.bb[0] + x); b = Math.min(b, s.bb[1]); c = Math.max(c, s.bb[2] + x); d = Math.max(d, s.bb[3]); }
  return [a - 20, b - 20, Math.max(120, c - a + 40), Math.max(60, d - b + 40)];
}
function noteSvg(s) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), low = Math.max(...s.map(x => x.bb[3])) + 20;
  svg.setAttribute('viewBox', `0 0 600 ${low}`); s.forEach(x => svg.append(makePath(x)));
  return svg;
}
function preview(el, item, x, rec, strokes, frame) {
  if (item.kind === 'ink') {
    if (!strokes.length) { el.innerHTML = '<p class="fine">You changed this again since.</p>'; return; }
    const set = new Set([...item.shown, ...item.other.map(strokeHash)]);
    el.append(inkSvg(strokes, (rec.strokes || []).filter(s => !set.has(strokeHash(s))), frame));
  } else if (!x) el.innerHTML = '<p class="fine">You deleted this one since.</p>';
  else {
    const head = item.kind === 'sermon' ? [x.title || 'Untitled', x.date, x.speaker, x.church, x.series, x.refs].filter(Boolean).join(' · ') : '', text = [x.text, x.t].filter(Boolean).join('\n\n');
    el.innerHTML = (head ? `<b>${esc(head)}</b>` : '') + (text ? `<div class="rvtext">${esc(text)}</div>` : '');
    if (item.kind === 'text') el.querySelector('.rvtext').style.color = inkColor(x.c);
    if (item.kind === 'note' && x.c) el.style.borderLeft = `8px solid ${x.c}`;
    if (x.s && x.s.length) el.append(noteSvg(x.s));
    if (item.kind === 'img') getMeta('_img/' + x.id).then(r => { if (r && r.data) { const i = new Image(); i.src = r.data; i.alt = 'The picture'; el.append(i); } });
  }
  const v = item.kind === 'ink' ? verseOf(strokes[0]) : verseOf(x);
  if (v) el.insertAdjacentHTML('beforeend', `<p class="fine">Beside verse ${v}</p>`);
}

async function render() {
  const body = $('#rvBody'), e = list[0]; if (!e) return show('review', false);
  const { key, item } = e, ser = item.kind === 'sermon';
  if (!ser) await saveAll();
  const rec = (ser ? await getMeta(key) : await loadRecord(key)) || {}, at = ser ? null : placeOf(key);
  const shownInk = item.kind === 'ink' ? (rec.strokes || []).filter(s => item.shown.includes(strokeHash(s))) : [], frame = item.kind === 'ink' && frameOf([...shownInk, ...item.other]);
  const now = ser ? (rec.id ? rec : null) : item.kind === 'ink' ? null : (rec[{ text: 'texts', note: 'notes', img: 'imgs' }[item.kind]] || []).find(x => x.id === item.ref);
  const mine = item.by === device(), who = shown => !mine ? '' : shown === item.here ? 'This device · ' : 'Your other device · ';
  const nb = at && at.nb !== 'main' && nbById(at.nb);
  body.innerHTML = `<p><b>${WHAT[item.kind]}</b>${at ? ` in ${esc(at.name)}${nb ? ` (${esc(nb.name)})` : ''}` : ''} was changed on two devices before they synced.${item.diff.length ? ` Different: ${item.diff.map(d => DIFF[d] || d).join(', ')}.` : ''}${list.length > 1 ? ` <span class="fine">${list.length} to go</span>` : ''}</p>
    <div class="rvtwo">${['shown', 'other'].map((p, i) => `<div class="rvcard"><div class="rvwho"><b>${i ? 'Older' : 'Newer'}</b><span class="fine">${who(!i)}${when(item.at[i])}</span></div><div class="rvbox"></div><button class="main" data-pick="${p}">Keep this one</button></div>`).join('')}</div>
    <div class="set-btns">${item.kind === 'img' ? '' : '<button data-pick="both">Keep both</button>'}${at ? `<button data-go>Open ${esc(at.name)}</button>` : ''}<button data-later>Decide later</button></div>
    <p class="fine">Until you pick, the newer one is ${ser ? 'in your sermons' : 'on the page'}. The one you don't keep goes to My Stuff → Trash on this device for 30 days.</p>`;
  const [a, b] = body.querySelectorAll('.rvbox');
  preview(a, item, now, rec, shownInk, frame); preview(b, item, item.kind === 'ink' ? null : item.other, rec, item.kind === 'ink' ? item.other : [], frame);
  body.querySelectorAll('[data-pick]').forEach(x => x.onclick = async () => {
    body.querySelectorAll('button').forEach(y => y.disabled = true);
    await settle(key, item, x.dataset.pick); await load();
    if (!list.length) toast('All settled');
  });
  body.querySelector('[data-later]').onclick = () => show('review', false);
  const go = body.querySelector('[data-go]');
  if (go) go.onclick = () => { show('review', false); open(at.b, at.c, verseOf(item.kind === 'ink' ? item.other[0] : item.other) || null); };
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
async function settle(key, item, pick) {
  if (item.kind === 'sermon') {
    const cur = await getMeta(key), id = newId();
    const aside = pick === 'shown' ? item.other : pick === 'other' ? cur : null;
    if (aside) await toTrash('sermon', `Sermon: ${aside.title || 'Untitled'} (version not kept)`, { ['_sermon/' + id]: { ...aside, id } });
    if (pick === 'other') await putMeta(key, { ...item.other, updated: Date.now() });
    if (pick === 'both') await putMeta('_sermon/' + id, { ...item.other, id, title: `${item.other.title || 'Untitled'} (other version)`, updated: Date.now() });
    if (pick !== 'shown') await loadSermons();
  } else {
    await saveAll();
    const { rec, gone } = answer(await loadRecord(key), item, pick, newId());
    if (gone) await toTrash('part', `${WHAT[item.kind]} · ${placeOf(key).name} (version not kept)`, {}, { key, part: gone });
    if (pick !== 'shown') {
      await saveRecord(key, rec.strokes, rec.texts, rec.notes, rec.extra || 0, rec.imgs || []);
      if (pages.some(p => p.key === key)) await reload();
    }
  }
  await answered(key, item.id);
}

on('synced', async keys => {
  if (!keys.some(k => k.startsWith(ASK))) return;
  const had = list.length; await load();
  if (list.length > had) toast('Changed on two devices: tap ⇄ in the top bar to pick which to keep');
});
load().then(() => { if (list.length && localStorage.getItem('ib.tour')) { show('review'); render(); } });

// Test site (sync is off there): makes an example on the open chapter, to try the window.
if (window.SCRIBBLE_TEST) {
  const b = document.createElement('button'); b.textContent = 'Try "changed on two devices"';
  b.onclick = async () => {
    await saveAll();
    const key = pages[0] && !pages[0].ro && pages[0].key; if (!key) return toast('Open a notebook first');
    const r = (await loadRecord(key)) || { strokes: [], texts: [], notes: [] }, id = newId(), now = Date.now();
    const word = (x, y, c) => [0, 1, 2].map(i => { const p = Array.from({ length: 14 }, (_, k) => [x + i * 34 + k * 2, y + Math.round(Math.sin(k + i) * 12), .5]).flat(); return { t: 'pen', z: 'm', c, w: 2.4, p, bb: [x + i * 34, y - 13, x + i * 34 + 27, y + 13] }; });
    const here = word(60, 160, '#1e6fd9'), there = word(150, 230, '#1e6fd9');
    const note = { id, x: 250, y: 90, z: 'm', t: 'Ask about this at small group on Thursday', s: [], h: 400 };
    await saveRecord(key, [...r.strokes, ...here], r.texts || [], [...(r.notes || []), note], r.extra || 0, r.imgs || []);
    await putMeta(ASK + key, withAsks(await getMeta(ASK + key), key, [
      { kind: 'ink', shown: here.map(strokeHash), other: there, diff: [] },
      { kind: 'note', ref: id, other: { ...note, t: 'Ask about this at church on Sunday' }, diff: ['text'] }], [now - 6e4, now - 36e5], true));
    show('menu', false); await reload(); await load(); show('review'); render();
  };
  $('#syncIn').after(b);
}
