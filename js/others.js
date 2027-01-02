// Other notebooks on the page, view only: the ones ticked in the notebook sheet (notebooks.js, ib.others) show with the
// open one. Highlights and ink on the text are dimmed (in another translation: highlights on the same words, or a line
// beside the verse when the wording differs; ink only from the badge). Margin notes get a column of their own to the
// right of the page (x > PAGE_W, at most two; none on a phone or with the margin hidden), so nothing of yours moves.
// A badge (letter + color) says which notebook; tapping it shows what's there, with Open there / Copy to this notebook.
// Nothing here is in page.strokes etc., so the pen, eraser, lasso, undo and saving can't touch it.
import { $, st, on, esc, show, toast, inkKey, refName, offX, zoneOf, inkColor, device, marginHidden, SVGNS } from './core.js';
import { loadRecord, writeHooks, getMeta } from './store.js';
import { overlay } from './page.js';
import { pages, scroller, currentPage, layout, open } from './viewer.js';
import { shownNbs, nbMark, nbLabel, toggleShown, switchTo } from './notebooks.js';
import { makePath, bbox } from './geometry.js';
import { iconSvg, ICON } from './notes.js';
import { copyHere } from './transfer.js';
import { markedVerse, liveChapter } from './mystuff.js';
import { trById, isLive, langOf, isRtl } from './translations.js';
import { viaHtml, keptNote } from './apibible.js';
import { SCALE, STRIP, COL, placePhrase, stack } from './othermath.js';

const svgEl = (name, at = {}) => { const e = document.createElementNS(SVGNS, name); for (const k in at) e.setAttribute(k, at[k]); return e; };
const div = (cls, css = {}) => { const d = document.createElement('div'); d.className = cls; Object.assign(d.style, css); return d; };
const isHl = s => s.t === 'hl';

overlay.load = async p => {
  p.others = p.ro ? [] : (await Promise.all(shownNbs().map(async nb => ({ nb, rec: await loadRecord(inkKey(nb.id, p.b, p.c)).catch(() => null) })))).filter(o => o.rec);
};

// Everything in a record as {k: kind, it, z: column, v: its verse on this page, top, bot (page units, as saved)}.
function itemsOf(p, rec) {
  const vs = Object.keys(p.vy).map(Number).sort((a, b) => a - b), here = v => { let r = vs[0] || 1; for (const x of vs) if (x <= v) r = x; return r; };
  const out = [], add = (k, it, z, top, bot, v) => out.push({ k, it, z, v: here(+(v ?? it.a?.v ?? 1)), anchored: !!it.a, ay: it.a ? it.a.y : 0, top, bot });
  for (const s of rec.strokes || []) { const z = zoneOf(s), b = s.bb || bbox(s.p); add('stroke', s, z, b[1] - s.w / 2, b[3] + s.w / 2, z === 't' ? (s.q && s.q[0] ? s.q[0][0] : s.vs && s.vs[0]) : undefined); }
  for (const t of rec.texts || []) if (t.t.trim()) add('text', t, zoneOf(t), t.y, t.y + t.s * 1.3 * t.t.split('\n').length + 6);
  for (const n of rec.notes || []) add('note', n, n.z || 'm', n.y, n.y + ICON);
  for (const i of rec.imgs || []) add('img', i, i.z || 'm', i.y, i.y + i.h);
  return out;
}

// The words of a highlight from another translation, found on this page: {bars: [{x0, x1, y, h}], miss: [verses not found]}.
function findHl(s, words) {
  const bars = [], miss = [];
  for (const [v, text, i0] of s.q || []) {
    const mine = words.filter(w => w.v === v), at = placePhrase(mine.map(w => w.t), text.split(' '), i0 || 0);
    if (!at) { miss.push(v); continue; }
    let line = null;
    for (const w of mine.slice(at[0], at[1] + 1)) {
      const x1 = 2 * w.x - w.x0;
      if (line && Math.abs(line.y - w.y) < 6 && w.x0 >= line.x0) line.x1 = x1; else bars.push(line = { x0: w.x0, x1, y: w.y, bot: w.bot });
    }
  }
  return { bars, miss };
}

overlay.draw = p => {
  p.el.querySelectorAll('.oth').forEach(e => e.remove());
  const was = p.needH; p.needH = 0;
  if (!p.others || !p.others.length) { if (was) p.measure(); return; }
  const hl = svgEl('svg', { class: 'layer oth ohlL', width: 1080, height: p.h }), pen = svgEl('svg', { class: 'layer oth openL', width: 1080, height: p.h }), box = div('oth oboxes');
  p.hlL.before(hl); p.penL.before(pen); p.boxL.before(box);
  const tags = [], dx = offX('t');                          // tags: {y, v, o, strong}
  let cols = 0, words = null;
  for (const o of p.others) {
    o.same = o.nb.tr === p.tr; o.items = itemsOf(p, o.rec); o.mark = nbMark(o.nb.id);
    const dyOf = it => it.a && p.vy[it.a.v] != null ? p.vy[it.a.v] - it.a.y : 0;
    for (const i of o.items.filter(i => i.z === 't')) {
      const { it } = i;
      if (o.same) {
        if (i.k === 'stroke') { const el = makePath(it); el.setAttribute('transform', `translate(${dx} ${dyOf(it)})`); (isHl(it) ? hl : pen).append(el); }
        if (i.k === 'text') box.append(textEl(it, it.x + dx, it.y + dyOf(it)));
      } else if (i.k === 'stroke' && isHl(it)) {
        i.found = findHl(it, words ||= p.pageWords());
        for (const b of i.found.bars) { const h = Math.min(it.w, p.lineH), under = it.w < 10; hl.append(svgEl('rect', { x: b.x0, width: b.x1 - b.x0, y: under ? b.bot - 4 : b.y - h / 2, height: h, fill: inkColor(it.c, true) })); }
        for (const v of i.found.miss) if (p.vy[v] != null) {
          const next = Math.min(p.textEnd - 30, ...Object.values(p.vy).filter(y => y > p.vy[v] + 8)), n = p.others.indexOf(o);
          const bar = div('oth obar nbc' + o.mark.c, { top: p.vy[v] + 'px', height: Math.max(20, next - p.vy[v] - 4) + 'px' }); bar.style.setProperty('--i', n); p.el.append(bar);
        }
      }
    }
    const mine = o.items.filter(i => i.z === 'm');
    o.col = mine.length > 0 && cols < 2 && device() !== 'phone';
    if (o.col) p.needH = Math.max(p.needH, column(p, o, mine, cols++));
    for (const i of o.items) tags.push({ y: p.vy[i.v] ?? 40, v: i.v, o, strong: i.z !== 'm' || !o.col });
  }
  // One badge per notebook beside each line where a marked verse starts. Notes that have a column show theirs there, so
  // here they only count while the margin is hidden (.only).
  const lines = [];
  for (const t of tags.sort((a, b) => a.y - b.y)) {
    let l = lines[lines.length - 1]; if (!l || t.y - l.y > 8) lines.push(l = { y: t.y, by: new Map() });
    const b = l.by.get(t.o) || { vs: new Set(), strong: false }; b.vs.add(t.v); b.strong ||= t.strong; l.by.set(t.o, b);
  }
  for (const l of lines) [...l.by].sort((a, b) => b[1].strong - a[1].strong).forEach(([o, b], n) => {
    const el = badge(p, o, [...b.vs]); el.classList.add('oth', 'ogut'); if (!b.strong) el.classList.add('only');
    if (l.by.size > 1) el.classList.add('two');
    el.style.top = l.y + 2 + Math.floor(n / 2) * 20 + 'px'; el.style.setProperty('--i', n % 2); p.el.append(el);
  });
  st.xw = Math.max(st.xw || 0, cols ? cols * COL + 8 : 0);
  if (p.needH || was) p.measure();
};

function textEl(t, x, y) {
  const d = div('otb', { left: x + 'px', top: y + 'px', width: t.w + 'px', fontSize: t.s + 'px', color: inkColor(t.c) }); d.textContent = t.t; return d;
}
function badge(p, o, verses) {
  const b = document.createElement('button'), what = `${nbLabel(o.nb)}, verse ${verses.sort((x, y) => x - y).join(', ')}`;
  b.className = `obadge othtap nbc${o.mark.c}`; b.textContent = o.mark.l; b.title = `From ${what}. Tap to see it.`; b.setAttribute('aria-label', `From ${what}`);
  b.onclick = e => { e.stopPropagation(); openCard(p, o, verses); };
  return b;
}

// One notebook's margin notes, beside the same verses. Returns how far down they reach.
function column(p, o, items, n) {
  const el = div('oth ocol', { left: 1080 + n * COL + 'px', width: COL + 'px' });
  el.innerHTML = `<div class="ohead"><span class="obadge nbc${o.mark.c}">${esc(o.mark.l)}</span><span>${esc(nbLabel(o.nb))}</span></div>`;
  const by = new Map();
  for (const i of items) { const k = i.anchored ? i.v : 0; by.set(k, [...(by.get(k) || []), i]); }
  const gs = [...by].map(([v, list]) => ({ v, list, y: v ? p.vy[v] ?? 0 : 0, t: Math.min(...list.map(i => i.top - i.ay)), b: Math.max(...list.map(i => i.bot - i.ay)), s: Math.min(...list.map(i => i.top)) })).sort((a, b) => a.y - b.y || a.v - b.v);
  let end = 0;
  (o.same ? gs.map(g => g.y) : stack(gs)).forEach((y, k) => {
    const g = gs[k], d = div('ogrp', { top: y + 'px', left: STRIP + 'px', transform: `scale(${SCALE})` }), ink = svgEl('svg', { class: 'layer', width: 400, height: 10 });
    for (const { k: kind, it, ay, v } of g.list) {
      if (kind === 'stroke') { const e = makePath(it); e.setAttribute('transform', `translate(0 ${-ay})`); if (isHl(it)) e.classList.add('ohl'); ink.append(e); }
      if (kind === 'text') d.append(textEl(it, it.x, it.y - ay));
      if (kind === 'note') { const b = document.createElement('button'); b.className = 'onote othtap'; b.innerHTML = iconSvg(it.c); b.setAttribute('aria-label', 'Sticky note'); Object.assign(b.style, { left: it.x + 'px', top: it.y - ay + 'px' }); b.onclick = () => openCard(p, o, [v]); d.append(b); }
      if (kind === 'img') d.prepend(picture(it, { left: it.x + 'px', top: it.y - ay + 'px', width: it.w + 'px', height: it.h + 'px' }));
    }
    d.append(ink); el.append(d);
    const b = badge(p, o, [...new Set(g.list.map(i => i.v))]); b.style.top = Math.max(0, y + g.t * SCALE) + 'px'; el.append(b);
    end = Math.max(end, y + g.b * SCALE);
  });
  p.el.append(el);
  return end;
}
function picture(im, css) {
  const e = document.createElement('img'); e.alt = ''; e.draggable = false; e.className = 'oimg'; Object.assign(e.style, css);
  getMeta('_img/' + im.id).then(r => { if (r && r.data) e.src = r.data; }).catch(() => {});
  return e;
}

// ---- what a badge shows
const sketch = list => {
  const b = list.map(s => s.bb || bbox(s.p)), w = Math.max(...list.map(s => s.w)) + 4;
  const x0 = Math.min(...b.map(k => k[0])) - w, y0 = Math.min(...b.map(k => k[1])) - w, x1 = Math.max(...b.map(k => k[2])) + w, y1 = Math.max(...b.map(k => k[3])) + w;
  const e = svgEl('svg', { viewBox: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`, class: 'osketch' }); e.style.width = x1 - x0 + 'px';
  for (const s of list.slice().sort((a, c) => isHl(c) - isHl(a))) { const k = makePath(s); if (isHl(s)) k.classList.add('ohl'); e.append(k); }
  return e;
};
const para = (cls, text) => { const d = div(cls); d.textContent = text; return d; };
// The marked verses as they read in that notebook: its own translation, with every marked word colored or underlined in
// place, as My Stuff shows them. Just the marked words if its text can't be loaded (an online Bible without internet).
function verseBlock(p, o, strokes) {
  const box = div('everse'), tr = o.nb.tr, vs = [...new Set(strokes.flatMap(s => (s.q || []).map(q => q[0])))].sort((a, b) => a - b);
  const all = (o.rec.strokes || []).filter(s => zoneOf(s) === 't' && s.q && s.q.length && s.q.every(x => x.length > 3));
  box.textContent = '…'; box.lang = langOf(tr, p.b); if (isRtl(tr, p.b)) box.dir = 'rtl';
  liveChapter(tr, p.b, p.c).then(r => {
    const html = vs.map(v => [v, r.verses[v] && markedVerse(r.verses[v], v, all, true, esc)]);
    if (html.some(x => !x[1])) throw new Error('no text');
    box.innerHTML = html.map(([v, h]) => `<sup>${v}</sup>${h}`).join(' ') +
      (r.notice ? `<p class="fine">${r.notice}</p>` : '') + (isLive(tr) && r.copyright ? `<p class="fine">${esc(trById(tr).name)}: ${esc(r.copyright)} ${viaHtml(r.src || trById(tr).src)} ${keptNote(r)}</p>` : '');
  }).catch(() => {
    box.replaceChildren(...strokes.filter(s => s.q && s.q.length).map(s => {
      const d = para('oquote', s.q.map(q => q[1]).join(' … ')); d.style.setProperty('--q', inkColor(s.c, isHl(s))); d.classList.toggle('pen', !isHl(s)); return d;
    }));
  });
  return box;
}
function openCard(p, o, verses) {
  const items = o.items.filter(i => verses.includes(i.v)), body = $('#othBody'), of = k => items.filter(i => i.k === k);
  const strokes = of('stroke'), onText = strokes.filter(i => i.z === 't');
  $('#othTitle').innerHTML = `<span class="obadge nbc${o.mark.c}">${esc(o.mark.l)}</span> ${esc(nbLabel(o.nb))}`;
  const list = div('olist');
  list.append(para('fine', `${refName(p.b, p.c)}:${verses.join(', ')}`));
  const onWordsOf = i => (i.it.q || []).length > 0;
  if (onText.some(onWordsOf)) list.append(verseBlock(p, o, onText.map(i => i.it)));
  for (const set of [strokes.filter(i => i.z === 'm'), strokes.filter(i => i.z === 'x'), onText.filter(i => !isHl(i.it) && !onWordsOf(i))]) if (set.length) list.append(sketch(set.map(i => i.it)));
  for (const { it } of of('text')) list.append(para('otext', it.t));
  for (const { it } of of('note')) { const d = div('ocard'); if (it.t.trim()) d.append(para('otext', it.t)); if (it.s && it.s.length) d.append(sketch(it.s)); if (d.firstChild) list.append(d); }
  for (const { it } of of('img')) list.append(picture(it, {}));
  // Marks on the text only fit where the words are the same: in another translation, highlights are copied onto the words
  // found here and the rest stays behind.
  const left = o.same ? [] : items.filter(i => i.z === 't' && !(i.found && i.found.bars.length && !i.found.miss.length));
  const can = items.filter(i => !left.includes(i)), acts = div('nbacts');
  acts.innerHTML = `<button class="add" id="othOpen">Open there</button><button class="add" id="othCopy"${can.length ? '' : ' disabled'}>Copy to this notebook</button>`;
  body.replaceChildren(list, ...(left.length ? [para('fine', `${can.length ? `${left.length} mark${left.length === 1 ? '' : 's'} on the text can't be copied` : "These marks can't be copied"}: the wording here is different.`)] : []), acts);
  const hide = document.createElement('button'); hide.className = 'add'; hide.textContent = 'Stop showing this notebook'; body.append(hide);
  $('#othOpen').onclick = async () => { show('othSheet', false); await switchTo(o.nb.id); open(p.b, p.c, verses[0], { noHistory: true }); };
  $('#othCopy').onclick = async e => {
    e.target.disabled = true; show('othSheet', false);
    if (!pages.includes(p)) return;
    const get = k => can.filter(i => i.k === k).map(i => i.it);
    await copyHere(p, { strokes: can.filter(i => i.k === 'stroke').flatMap(i => i.found ? i.found.bars.map(b => onWords(p, i.it, b)) : [i.it]), texts: get('text'), notes: get('note'), imgs: get('img') });
  };
  hide.onclick = () => { show('othSheet', false); toggleShown(o.nb.id, false); };
  show('othSheet');
}
// A highlight stroke over words of this page.
function onWords(p, s, b) {
  const dx = offX('t'), y = s.w < 10 ? b.bot - 4 + s.w / 2 : b.y, pts = [b.x0 - dx, y, 0.5, b.x1 - dx, y, 0.5].map(n => Math.round(n * 10) / 10);
  return { t: 'hl', c: s.c, w: s.w, f: 1, z: 't', p: pts, bb: bbox(pts), a: p.anchorAt(y) };
}

// ---- keeping up: another choice of notebooks, the margin on the other side, or a change to a notebook that shows
let running = null, again = false;
export function refresh() {
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      const list = pages.slice(); for (const p of list) await overlay.load(p);
      const cur = currentPage(), y = cur ? scroller.scrollTop / st.k - cur.el.offsetTop : 0, had = st.xw;
      st.xw = 0;
      for (const p of list) if (pages.includes(p)) overlay.draw(p);
      layout();
      if (cur && pages.includes(cur)) scroller.scrollTop = (cur.el.offsetTop + y) * st.k;
      if (st.xw && !had && !marginHidden()) toast('Their margin notes are to the right of the page: slide it over, or zoom out');
    } while (again);
  })();
  return running.finally(() => { running = null; });
}
on('others', refresh);
on('side', refresh);
on('notebook', () => { st.xw = 0; });
on('notebook-renamed', () => { if (shownNbs().length) refresh(); });
let timer;
const changed = keys => {
  const shown = shownNbs(); if (!keys || !shown.length) return;
  if (!pages.some(p => !p.ro && shown.some(n => keys.includes(inkKey(n.id, p.b, p.c))))) return;
  clearTimeout(timer); timer = setTimeout(refresh, 300);
};
writeHooks.push(changed);
on('synced', changed);
