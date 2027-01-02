// Commentary tab: public-domain commentaries (local texts/comm/ files, or live from bible.helloao.org).
// Each has a short background (who wrote it, from what tradition, how it's regarded) so you know
// what perspective you're reading. The whole chapter's notes are shown; the note covering the
// verse you're on is marked and scrolled to. The picker lists who comments on your verse first, from an index of
// every note (texts/commx, build_commentary.py --index), with quick facts for each (commlist.js).
import { B, esc, refName, on as onEvent } from './core.js';
import { marks, saveMarks } from './marks.js';
import { loadBook } from './translations.js';
import { withoutLatin } from './latin.js';
import { splitNote, SPLITS } from './versesplit.js';
import { savedBook } from './commoffline.js';
import { COMMENTARIES, KINDS, ORDER, commById, noteFor } from './commlist.js';

// Notes for one chapter: from the local book file (texts/comm/<id>/<BOOK>.json, made by
// build_commentary.py and kept out of git because all of them are ~234 MB) when it's there,
// or from a download on this device (commoffline.js), otherwise live from the same free source, one chapter at a time (the service worker keeps a copy
// for offline use). -> {i, v: {verse: text}} or null; throws when offline with nothing saved.
const API = 'https://bible.helloao.org/api/c';
const books = new Map(), chapters = new Map();
function localBook(id, b) {
  const k = id + '.' + b;
  if (!books.has(k)) books.set(k, fetch(`texts/comm/${id}/${B[b].code}.json`).then(r => r.ok ? r.json() : null).catch(() => null));
  return books.get(k);
}
async function onlineChapter(id, b, c) {
  const k = `${id}.${b}.${c}`;
  if (!chapters.has(k)) chapters.set(k, fetch(`${API}/${id}/${B[b].code}/${c + 1}.json`).then(async r => {
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(r.status);
    const d = (await r.json()).chapter, v = {};
    for (const x of d.content || []) if (x.type === 'verse') {
      const t = (x.content || []).map(p => typeof p === 'string' ? p : p.text || '').join('').trim();
      if (t) v[x.number] = t;
    }
    const i = (d.introduction || '').trim();
    return Object.keys(v).length || i ? { v, ...(i ? { i } : {}) } : null;
  }).catch(e => { chapters.delete(k); throw e; }));
  return chapters.get(k);
}
async function commChapter(id, b, c) {
  const k = `${id}.${b}`, mine = books.has(k) ? undefined : await savedBook(id, B[b].code);
  if (mine !== undefined) return (mine && mine[c]) || null;
  const book = await localBook(id, b);
  return book ? book[c] || null : onlineChapter(id, b, c);
}
const paras = t => esc(t).split(/\n\s*\n/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');

// ---- who comments on what. texts/commx/<BOOK>.json: per chapter {id: [verse, words, verse, words, ...]}
// (verse 0 = only an introduction to the chapter);
// texts/commx/summary.json: {id: [% of chapters with notes, per section of SECTIONS]}.
const SECTIONS = ['Law', 'Hist', 'Poet', 'Proph', 'Gosp', 'Acts', 'Ltrs', 'Rev'];
// -> {on: [...], near: [...], none: [...]} of {c, n}
function whoComments(idx, v) {
  const out = { on: [], near: [], none: [] };
  for (const id of ORDER) {
    const c = commById(id), list = idx && idx[id], n = list && list.length ? noteFor(list, v, c.notes) : null;
    out[!n ? 'none' : n.near ? 'near' : 'on'].push({ c, n });
  }
  return out;
}
const chapterIndex = f => loadBook('commx', f.b).then(x => x[f.c] || {}).catch(() => null);
const badge = c => `<span class="cbadge k-${c.kind}">${KINDS[c.kind][0]}</span>`;
const size = w => w < 60 ? 'a line or two' : w < 250 ? 'short' : w < 900 ? 'medium' : 'long';
// Favorites (synced, marks.commFavs): one-tap buttons under the name, and first in each group of the list.
const favs = () => ((marks.commFavs && marks.commFavs.ids) || []).filter(id => COMMENTARIES.some(c => c.id === id));
const star = id => { const y = favs().includes(id), t = y ? 'Remove from favorites' : 'Add to favorites'; return `<button class="cstar${y ? ' on' : ''}" data-star="${id}" title="${t}" aria-label="${t}: ${esc(commById(id).name)}" aria-pressed="${y}">${y ? '★' : '☆'}</button>`; };
function wireStars(root) {
  root.querySelectorAll('[data-star]').forEach(b => b.onclick = () => {
    const id = b.dataset.star, l = favs();
    marks.commFavs = { ids: l.includes(id) ? l.filter(x => x !== id) : [...l, id], at: Date.now() };
    saveMarks();                                          // 'marks' redraws the list
  });
}
onEvent('marks', () => { if (cur && cur.el.isConnected && cur.el.querySelector('.cpick')) drawPicker(); });
let picking = false, cur = null;                          // cur = {el, f, on, id}: what's drawn now

async function drawPicker() {
  const { el, f, on, id } = cur, box = el.querySelector('.cpick'), idx = await chapterIndex(f);
  if (!cur || cur.el !== el || !box.isConnected) return;
  const w = idx ? whoComments(idx, f.v) : null, ref = `${refName(f.b, f.c)}:${f.v}`, cnt = el.querySelector('.ccount');
  cnt.textContent = w ? `${w.on.length} of ${COMMENTARIES.length} comment on ${ref}` : '';
  el.querySelector('#commBtn').setAttribute('aria-expanded', picking);
  const fl = favs(), fb = el.querySelector('.cfavs'), has = i => !w || w.on.some(x => x.c.id === i) ? '' : w.near.some(x => x.c.id === i) ? 'elsewhere in this chapter' : 'no notes on this chapter';
  el.querySelector('.chead .cstar').outerHTML = star(id); wireStars(el.querySelector('.chead'));
  fb.hidden = !fl.length;
  fb.innerHTML = fl.map(i => `<button data-id="${i}" class="${i === id ? 'on ' : ''}${has(i) ? 'off' : ''}" title="${esc(commById(i).name)}${has(i) ? ': ' + has(i) : ''}">${esc(commById(i).name.replace(/ \(.*| Open Study Notes| Reference Notes/, ''))}</button>`).join('');
  fb.querySelectorAll('button').forEach(b => b.onclick = () => { picking = false; on.pick(b.dataset.id); });
  box.hidden = !picking;
  if (!picking) return;
  const first = l => [...l.filter(x => fl.includes(x.c.id)), ...l.filter(x => !fl.includes(x.c.id))];
  const row = ({ c, n }) => `<div class="cwrap"><button class="crow${c.id === id ? ' on' : ''}" data-id="${c.id}"><span class="cr1"><b>${esc(c.name)}</b>${badge(c)}<i>${n ? (n.near ? (n.from ? `nearest: v. ${n.from}` : 'chapter overview') : `${size(n.words)}`) : ''}</i></span>` +
    `<small>${esc(c.view)} · ${esc(c.style)} · ${c.when}</small><small><b>Good for</b> ${esc(c.good)}</small></button>${star(c.id)}</div>`;
  const group = (t, l) => l.length ? `<h4>${t}</h4>${first(l).map(row).join('')}` : '';
  const open = [...box.querySelectorAll('details')].map(d => d.open);      // starring keeps the list as it was
  box.innerHTML = (w ? group(`On ${ref}`, w.on) + group(`Elsewhere in ${refName(f.b, f.c)}`, w.near) + (w.none.length ? `<details><summary>No notes on this chapter (${w.none.length})</summary>${first(w.none).map(row).join('')}</details>` : '')
    : group('All commentaries (couldn\'t load what each one covers)', ORDER.map(i => ({ c: commById(i) })))) +
    `<details class="cguide"><summary>Which ones cover which parts of the Bible</summary><div class="cgt"></div></details>` +
    `<details><summary>What the labels mean</summary>${Object.keys(KINDS).map(k => `<p class="fine"><span class="cbadge k-${k}">${KINDS[k][0]}</span> ${KINDS[k][1]}</p>`).join('')}</details>`;
  box.querySelectorAll('.crow').forEach(b => b.onclick = () => { picking = false; on.pick(b.dataset.id); });
  wireStars(box);
  box.querySelector('.cguide').ontoggle = async e => {
    const out = e.target.querySelector('.cgt'); if (!e.target.open || out.innerHTML) return;
    try {
      const sum = await (await fetch('texts/commx/summary.json')).json(), here = sectionOf(f.b);
      out.innerHTML = `<table><tr><th></th>${SECTIONS.map((s, i) => `<th${i === here ? ' class="here"' : ''}>${s}</th>`).join('')}</tr>` + ORDER.map(i => `<tr><td>${esc(commById(i).name)}</td>${sum[i].map((p, k) => `<td${k === here ? ' class="here"' : ''} title="${p}% of chapters">${p >= 90 ? '●' : p >= 10 ? '◐' : p ? '·' : ''}</td>`).join('')}</tr>`).join('') + '</table><p class="fine">● nearly every chapter &nbsp; ◐ some chapters &nbsp; · a few</p>';
    } catch (err) { out.innerHTML = '<p class="fine">Couldn\'t load this. Try again when you\'re online.</p>'; }
  };
  box.querySelectorAll('details').forEach((d, i, all) => { if (open.length === all.length && open[i]) d.open = true; });
}
const sectionOf = b => [4, 16, 21, 38, 42, 43, 64, 65].findIndex(z => b <= z);

export async function renderCommentary(el, f, id, on) {
  const cm = commById(id);
  cur = { el, f, on, id: cm.id };
  el.innerHTML = `<div class="chead"><button id="commBtn" class="commbtn" title="Choose a commentary"><span class="cr1"><b>${esc(cm.name)}</b>${badge(cm)}<i>Change ▾</i></span><small>${esc(cm.view)} · ${esc(cm.style)} · ${esc(cm.covers)}</small><small class="ccount"></small></button>${star(cm.id)}</div><div class="cfavs" hidden></div><div class="cpick" hidden></div>` +
    `<details class="cabout"><summary>About this commentary</summary><p><b>Good for</b> ${esc(cm.good)}.<br><b>Keep in mind</b> ${esc(cm.mind)}.</p>${cm.about}</details><div class="cbody"><p class="fine">Loading…</p></div>`;
  el.querySelector('#commBtn').onclick = () => { picking = !picking; drawPicker(); if (picking) el.scrollTop = 0; };
  drawPicker();
  const body = el.querySelector('.cbody');
  let ch;
  try { ch = await commChapter(cm.id, f.b, f.c); }
  catch (e) { body.innerHTML = `<p class="fine">Couldn't load ${esc(cm.name)} for ${refName(f.b, f.c)}. You may be offline: on this device it loads online the first time you open each chapter, then works offline. To keep all of it, download it in Settings ⚙ → Bibles &amp; keys.</p>`; return; }
  if (ch && cm.id === 'john-calvin') {                       // leave out the Latin printed beside the English (a few notes are only Latin)
    const v = {};
    for (const k of Object.keys(ch.v)) { const t = withoutLatin(ch.v[k]); if (t.trim()) v[k] = t; }
    ch = { ...ch, v };
  }
  if (!ch) {
    const idx = await chapterIndex(f), w = idx && whoComments(idx, f.v), l = w ? [...w.on, ...w.near].slice(0, 5) : [];
    body.innerHTML = `<p class="fine">${esc(cm.name)} has no notes on ${refName(f.b, f.c)}.${l.length ? ' These do:' : ''}</p><div class="calt">${l.map(({ c }) => `<button class="mini" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
    body.querySelectorAll('[data-id]').forEach(b => b.onclick = () => on.pick(b.dataset.id));
    return;
  }
  const keys = Object.keys(ch.v).map(Number).sort((a, b) => a - b);
  body.innerHTML = (ch.i ? `<details class="cintro"${keys.length ? '' : ' open'}><summary>Introduction to ${refName(f.b, f.c)}</summary>${paras(ch.i)}</details>` : '') +
    keys.map((v, i) => {
      const end = i + 1 < keys.length ? keys[i + 1] - 1 : null;
      const label = end && end > v ? `${v}–${end}` : (end == null && i > 0 ? `${v}ff.` : `${v}`);
      const name = refName(f.b, f.c).replace(/ \d+$/, '').replace('Psalms', 'Psalm');
      const s = SPLITS[cm.id] && splitNote(SPLITS[cm.id], ch.v[v], v, end ?? 999, name);
      if (s) return groupHTML(s, `${refName(f.b, f.c)}:`, SPLITS[cm.id] === 'luther' ? 'Luther' : 'Calvin');
      return `<div class="cnote" data-v="${v}" data-end="${end ?? 999}"><button class="cref" data-v="${v}">${refName(f.b, f.c)}:${label}</button>${paras(ch.v[v])}</div>`;
    }).join('');
  body.querySelectorAll('.cref').forEach(b => b.onclick = () => on.go(f.b, f.c, +b.dataset.v));
  body.querySelectorAll('.cup').forEach(b => b.onclick = () => { const d = b.closest('.cgroup').querySelector('.cwhole'); d.open = true; d.scrollIntoView({ block: 'center' }); });
}
// A passage he comments on together, taken apart by verse (versesplit.js): what he says about the passage as a whole first
// (folded), then each verse with its text and his comment.
function groupHTML(s, ref, who) {
  const span = (a, z) => z === 999 ? `${a}ff.` : z > a ? `${a}–${z}` : `${a}`, all = ref + span(s.lo, s.hi);
  const quotes = l => l.map(q => `<p class="cq"><b>${q[2] ? esc(q[2]) + ' v. ' : ''}${q[0]}</b> ${esc(q[1])}</p>`).join('');
  const notes = l => l.length ? `<div class="cfn">${paras(l.join('\n\n'))}</div>` : '';
  const many = s.hi > s.lo, rest = s.whole || s.quote.length || s.notes.length;
  return `<section class="cgroup">${many ? `<div class="cgh"><b>${all}</b> ${who} takes these verses together</div>` : ''}` +
    (rest ? `<details class="cwhole" data-v="${s.lo}" data-end="${s.hi}"><summary>${s.whole ? (many ? 'His comment on the passage as a whole' : 'His introduction to the verse') : s.quote.length ? 'The verses without a comment of their own' : 'Footnotes'}</summary>${s.whole ? paras(s.whole) : ''}${s.whole && s.quote.length ? '<h5>The passage</h5>' : ''}${quotes(s.quote)}${notes(s.notes)}</details>` : '') +
    s.parts.map(p => `<div class="cnote"${p.v ? ` data-v="${p.v}" data-end="${p.end}"` : ''}>${p.v ? `<button class="cref" data-v="${p.v}">${ref}${span(p.v, p.end)}</button>` : ''}${p.ref ? `<span class="cpar">${p.v ? 'his note on ' : ''}${esc(p.ref)}</span>` : ''}` +
      `${many && s.whole && p.v ? `<button class="cup" title="His comment on ${all} as a whole">on ${span(s.lo, s.hi)} ↑</button>` : ''}${quotes(p.quote)}${paras(p.text)}${notes(p.notes)}</div>`).join('') + '</section>';
}
// Mark (and scroll to) the note that covers verse v.
export function commFocus(el, v, scroll) {
  if (cur && cur.el === el && cur.f.v !== v) { cur.f = { ...cur.f, v }; drawPicker(); }     // another verse: who comments on it
  let hit = null;
  for (const n of el.querySelectorAll('.cnote')) {
    const on = +n.dataset.v <= v && v <= +n.dataset.end;
    n.classList.toggle('here', on);
    if (on && !hit) hit = n;
  }
  // no comment of its own: what he says about the passage it's in
  for (const d of el.querySelectorAll('.cwhole')) {
    const on = !hit && +d.dataset.v <= v && v <= +d.dataset.end;
    d.classList.toggle('here', on);
    if (on) { d.open = true; hit = d; }
  }
  if (hit && scroll && !picking) { const bar = el.querySelector('.cfavs'); el.scrollTop = hit.offsetTop - 8 - (bar ? bar.offsetHeight : 0); }      // below the pinned favorites
}
