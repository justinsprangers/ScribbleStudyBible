// Reading plans and the daily reading log (replaces the separate BibleTracker app).
//
// Log: every "I read this chapter" is an event [chapKey, 'YYYY-MM-DD', +1 | -1]. Each device appends only to
// its own record "_reads/<device>" (and an import goes to "_reads/import"), so sync never has two devices
// overwriting the same record. Counts come from adding up every device's events.
// Plans: "_plans" = [{id, name, kind, start, days: [[chapKey, ...], ...], why: {chapKey: verse}}]. A plan has
// no check marks of its own: a day is done when its chapters have been logged on or after the plan's start
// (a chapter listed twice in a plan needs two reads).
// Plans slower than a chapter a day list parts of chapters ("JHN.3:1-18"): a part is logged under its own key,
// and counts as read once the part or its whole chapter has been logged since the start.
// Read prompt: when you've scrolled to a chapter's end after spending a fair share of its reading time on it,
// a small bar asks whether to log it (Settings: "Offer to mark chapters read"). Never logged without a tap.
import { $, B, NT_START, st, esc, on, emit, toast, ask, show, chapKey, refName, closesOnGo } from './core.js';
import { getMeta, putMeta, getPrefix } from './store.js';
import { open, pages, scroller } from './viewer.js';
import { toTrash } from './trash.js';
import { findBook, loadSemantic, meaningSearch, topicSearch, parseNaveRef } from './search.js';

// ---- dates (local calendar days)
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const addDays = (s, n) => { const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + n)); return d.toISOString().slice(0, 10); };
const nice = s => new Date(s + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' });

// ---- chapters (and parts of chapters: "JHN.3:1-18", for plans slower than a chapter a day)
const ALL = [];                       // every chapter key in canonical order
const IDX = {};                       // chapKey -> [b, c]
B.forEach((bk, b) => bk.ch.forEach((_, c) => { const k = chapKey(b, c); IDX[k] = [b, c]; ALL.push(k); }));
const PART = /^([^:]+):(\d+)-(\d+)$/;
const base = k => k.split(':')[0];                         // part key -> its chapter key
const label = k => { const [b, c] = IDX[base(k)], m = PART.exec(k); return refName(b, c) + (m ? `:${m[2]}–${m[3]}` : ''); };
// Length of each verse in a chapter (letters of text), [[verse, length], ...]
const versesCache = {};
const verseLens = k => versesCache[k] ??= (() => {
  const [b, c] = IDX[k], out = [];
  for (const [, h] of B[b].ch[c]) for (const piece of h.split(/(?=<sup data-v=")/)) {
    const m = /^<sup data-v="(\d+)"/.exec(piece), n = piece.replace(/<sup[^>]*>.*?<\/sup>/, '').replace(/<[^>]+>/g, '').length;
    if (m) out.push([+m[1], n]); else if (out.length) out[out.length - 1][1] += n;
  }
  return out;
})();
const weightCache = {};
const weight = k => weightCache[k] ??= (() => {
  const m = PART.exec(k);
  if (m) return verseLens(m[1]).filter(([v]) => v >= +m[2] && v <= +m[3]).reduce((t, [, n]) => t + n, 0);
  const [b, c] = IDX[k]; let n = 0; for (const [, h] of B[b].ch[c]) n += h.replace(/<[^>]+>/g, '').length; return n;
})();
const bookKeys = code => { const b = B.findIndex(x => x.code === code); return B[b].ch.map((_, c) => chapKey(b, c)); };
const range = (code, c1, c2) => bookKeys(code).slice(c1 - 1, c2 ?? c1);
const books = (from, to) => { const a = B.findIndex(x => x.code === from), z = B.findIndex(x => x.code === to); return ALL.filter(k => { const b = IDX[k][0]; return b >= a && b <= z; }); };

// Split chapters into n days of about equal length (whole chapters, in order).
function split(keys, n) {
  const total = keys.reduce((s, k) => s + weight(k), 0), days = Array.from({ length: n }, () => []);
  let acc = 0;
  for (const k of keys) {
    const i = Math.min(n - 1, Math.floor((acc + weight(k) / 2) / total * n));
    days[i].push(k); acc += weight(k);
  }
  return days;
}

// Spread chapters over n days. With more days than chapters, chapters are cut into parts of about a day's
// reading each (by length, at verse breaks), so a plan can go slower than a chapter a day. pieces: cut every
// chapter into that many parts instead (from "chapters a day" under 1: 0.5 -> halves).
function plan(keys, n, pieces = 0) {
  if (n <= keys.length && !pieces) return split(keys, n);
  const day = keys.reduce((t, k) => t + weight(k), 0) / n, parts = [];
  for (const k of keys) {
    const vs = verseLens(k), m = Math.max(1, Math.min(vs.length, pieces || Math.round(weight(k) / day)));
    if (m === 1) { parts.push(k); continue; }
    const tot = weight(k), groups = Array.from({ length: m }, () => []);
    let acc = 0;
    for (const [v, len] of vs) { groups[Math.min(m - 1, Math.floor((acc + len / 2) / tot * m))].push(v); acc += len; }
    for (const g of groups) if (g.length) parts.push(`${k}:${g[0]}-${g[g.length - 1]}`);
  }
  return pieces ? parts.map(k => [k]) : split(parts, n);
}

// ---- the plans you can start
// Chronological order: our own arrangement by when events happened / books were written (approximate:
// scholars differ on many placements). Not copied from a published plan.
const CHRONO = [
  ['GEN', 1, 11], ['JOB'], ['GEN', 12, 50], ['EXO'], ['LEV'], ['NUM'], ['DEU'], ['PSA', 90], ['JOS'], ['JDG'], ['RUT'],
  ['1SA'], ['2SA'], ['1CH'], ['PSA', 1, 89], ['PSA', 91, 150], ['1KI', 1, 11], ['2CH', 1, 9], ['PRO'], ['SNG'], ['ECC'],
  ['1KI', 12, 22], ['2CH', 10, 20], ['2KI', 1, 14], ['JOL'], ['JON'], ['AMO'], ['HOS'], ['2KI', 15, 17], ['MIC'], ['ISA'],
  ['2KI', 18, 25], ['2CH', 21, 36], ['NAM'], ['ZEP'], ['HAB'], ['JER'], ['LAM'], ['OBA'], ['EZK'], ['DAN'],
  ['EZR', 1, 6], ['HAG'], ['ZEC'], ['EST'], ['EZR', 7, 10], ['NEH'], ['MAL'],
  ['MAT'], ['MRK'], ['LUK'], ['JHN'], ['ACT', 1, 14], ['JAS'], ['GAL'], ['ACT', 15, 18], ['1TH'], ['2TH'], ['ACT', 19],
  ['1CO'], ['2CO'], ['ROM'], ['ACT', 20, 28], ['EPH'], ['PHP'], ['COL'], ['PHM'], ['1TI'], ['TIT'], ['1PE'], ['2TI'],
  ['2PE'], ['HEB'], ['JUD'], ['1JN'], ['2JN'], ['3JN'], ['REV'],
];
const chronoKeys = () => CHRONO.flatMap(([code, a, z]) => a ? range(code, a, z ?? a) : bookKeys(code));

const SCOPES = {
  all: ['Whole Bible', () => ALL],
  ot: ['Old Testament', () => ALL.filter(k => IDX[k][0] < NT_START)],
  nt: ['New Testament', () => ALL.filter(k => IDX[k][0] >= NT_START)],
  gospels: ['The four Gospels', () => books('MAT', 'JHN')],
  paul: ["Paul's letters", () => books('ROM', 'PHM')],
  wisdom: ['Psalms and Proverbs', () => [...bookKeys('PSA'), ...bookKeys('PRO')]],
  books: ['Books I pick…', null],
};
// Books for a custom plan, chosen in a grid (#bookPick).
const picked = new Set();
const GROUPS = [['Law', 'GEN', 'DEU'], ['History', 'JOS', 'EST'], ['Wisdom', 'JOB', 'SNG'], ['Prophets', 'ISA', 'MAL'],
  ['Gospels', 'MAT', 'JHN'], ['Acts', 'ACT', 'ACT'], ["Paul's letters", 'ROM', 'PHM'], ['Other letters', 'HEB', 'JUD'], ['Revelation', 'REV', 'REV']];
const bIdx = code => B.findIndex(b => b.code === code);
function pickBooks(done) {
  const body = $('#bpBody');
  const draw = () => {
    const ch = [...picked].reduce((s, b) => s + B[b].ch.length, 0);
    const btn = i => `<button class="bpb${picked.has(i) ? ' on' : ''}" data-b="${i}">${esc(B[i].name)}<small>${B[i].ch.length}</small></button>`;
    const grid = (lo, hi) => `<div class="bpgrid">${B.slice(lo, hi).map((_, j) => btn(lo + j)).join('')}</div>`;
    body.innerHTML = `<div class="bpquick">${[['All OT', 0, NT_START], ['All NT', NT_START, B.length], ...GROUPS.map(([n, a, z]) => [n, bIdx(a), bIdx(z) + 1])]
        .map(([n, lo, hi]) => `<button class="mini" data-lo="${lo}" data-hi="${hi}" title="Tap to add; tap again to remove">${esc(n)}</button>`).join('')}<button class="mini" data-clear>Clear</button></div>
      <h4>Old Testament</h4>${grid(0, NT_START)}<h4>New Testament</h4>${grid(NT_START, B.length)}
      <div class="bpfoot"><span class="fine"><b>${picked.size}</b> book${picked.size === 1 ? '' : 's'} · <b>${ch}</b> chapters</span><button id="bpDone">Done</button></div>`;
    body.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { const i = +b.dataset.b; picked.has(i) ? picked.delete(i) : picked.add(i); draw(); });
    body.querySelectorAll('[data-lo]').forEach(b => b.onclick = () => {
      const r = []; for (let i = +b.dataset.lo; i < +b.dataset.hi; i++) r.push(i);
      const all = r.every(i => picked.has(i)); r.forEach(i => all ? picked.delete(i) : picked.add(i)); draw();
    });
    body.querySelector('[data-clear]').onclick = () => { picked.clear(); draw(); };
    $('#bpDone').onclick = () => show('bookPick', false);
  };
  draw(); show('bookPick');
  const m = $('#bookPick'), mo = new MutationObserver(() => { if (m.hidden) { mo.disconnect(); done(); } });
  mo.observe(m, { attributes: true, attributeFilter: ['hidden'] });
}
export const KINDS = {
  year: 'Bible in a year (Genesis to Revelation)',
  chrono: 'Chronological (in the order things happened)',
  both: 'Old and New Testament each day',
  custom: 'Custom: pick what and how long',
  topic: 'From a topic (finds chapters about it)',
};

async function buildPlan(f) {
  const n = Math.max(1, Math.min(2000, Math.round(+f.days || 365)));
  let days, why;
  if (f.kind === 'year') days = plan(ALL, n);
  else if (f.kind === 'chrono') days = plan(chronoKeys(), n);
  else if (f.kind === 'both') {
    const streams = [books('GEN', 'EST'), books('JOB', 'MAL'), books('MAT', 'REV')].map(s => plan(s, n));
    days = streams[0].map((_, i) => streams.flatMap(s => s[i]));
  } else if (f.kind === 'custom') {
    let keys = f.scope === 'books' ? f.books.flatMap(b => B[b].ch.map((_, c) => chapKey(b, c))) : SCOPES[f.scope][1]();
    if (!keys.length) throw new Error('Pick at least one book.');
    const per = +f.per > 0 ? Math.max(0.05, +f.per) : 0;      // chapters a day; under 1 = parts of chapters
    const nd = Math.min(2000, per ? Math.ceil(keys.length / per) : n);
    days = per && Number.isInteger(per) ? Array.from({ length: nd }, (_, i) => keys.slice(i * per, i * per + per)) : per && per < 1 ? plan(keys, nd, Math.round(1 / per)) : plan(keys, nd);
  } else {
    const q = f.topic.trim();
    if (!q) throw new Error('Type a topic first, e.g. "prayer" or "God\'s promises in hard times".');
    const per = Math.max(1, Math.round(+f.per || 1)), want = n * per;
    const score = {}; why = {};
    // 1) Nave's Topical Bible: chapters it lists under a matching topic (curated, public domain).
    const first = q.toLowerCase().split(/\s+/)[0].replace(/(ies|es|s|ing|ed)$/, '');
    for (const t of topicSearch(q).slice(0, 3).filter(t => t[0].toLowerCase().includes(first)))
      for (const line of t[1]) for (const ref of (line[2] || '').split(' ')) {
        const p = parseNaveRef(ref); if (!p) continue;
        const k = chapKey(p.b, p.c - 1);
        score[k] = Math.min(0.45, (score[k] || 0) + 0.15);
        if (p.v1 && !why[k]) why[k] = p.v1;
      }
    // 2) Meaning search on the device: chapters whose verses are closest in meaning to your words.
    try {
      await loadSemantic(msg => { $('#rdStatus').textContent = msg; });
      $('#rdStatus').textContent = 'Finding chapters…';
      const best = {};
      for (const h of await meaningSearch(q, { all: true, limit: Math.max(300, want * 8) })) {
        const k = chapKey(h.b, h.c);
        best[k] = (best[k] || 0) + 1;            // a chapter counts its best verse and half its second, so long chapters of short sayings don't pile up points
        if (best[k] === 1) { score[k] = (score[k] || 0) + h.s; why[k] ??= h.v; } else if (best[k] === 2) score[k] += h.s * 0.5;
      }
    } catch (e) { if (!Object.keys(score).length) throw new Error("Couldn't load the Meaning search (it needs internet the first time): " + e.message); }
    // No more than a few chapters from one book, so a long topic plan isn't all Psalms.
    const cap = Math.max(2, Math.ceil(want / 6)), perBook = {}, top = [];
    for (const k of Object.keys(score).sort((a, z) => score[z] - score[a])) {
      const b = IDX[k][0];
      if ((perBook[b] || 0) >= cap) continue;
      perBook[b] = (perBook[b] || 0) + 1; top.push(k);
      if (top.length >= want) break;
    }
    if (!top.length) throw new Error('No chapters matched that topic.');
    top.sort((a, z) => ALL.indexOf(a) - ALL.indexOf(z));
    days = Array.from({ length: Math.ceil(top.length / per) }, (_, i) => top.slice(i * per, i * per + per));
    for (const k of Object.keys(why)) if (!top.includes(k)) delete why[k];
  }
  days = days.filter(d => d.length);
  const name = f.name.trim() || (f.kind === 'topic' ? `Topic: ${f.topic.trim()}` : f.kind === 'custom' ? (f.scope === 'books' ? f.books.map(b => B[b].name).join(', ') : SCOPES[f.scope][0]) : KINDS[f.kind].replace(/ \(.*\)$/, ''));
  return { id: Date.now().toString(36), name, kind: f.kind, start: f.start || today(), days, why: why || {}, created: Date.now() };
}

// "When Scribble opens: Today's reading plan" -> where to open: the first unread entry of the earliest
// unfinished day up to today, across your plans. null when nothing is due (the app opens where you left off).
export async function startTarget() {
  if (localStorage.getItem('ib.startAt') !== 'plan') return null;
  await ready;
  for (const p of plans) {
    const ps = planState(p);
    if (ps.idx < 0) continue;
    const i = ps.done.findIndex((d, j) => !d && j <= ps.idx);
    if (i < 0) continue;
    const k = p.days[i][ps.got[i].indexOf(false)], [b, c] = IDX[base(k)], m = PART.exec(k);
    return { b, c, v: m ? +m[2] : undefined };
  }
  return null;
}
{
  const s = $('#startAt');
  s.value = localStorage.getItem('ib.startAt') || 'last';
  s.onchange = () => localStorage.setItem('ib.startAt', s.value);
}

// ---- state
let plans = [], logs = {};            // logs: chapKey -> sorted dates (one per read)
const DEV = localStorage.getItem('ib.dev') || (() => { const d = Math.random().toString(36).slice(2, 8); localStorage.setItem('ib.dev', d); return d; })();
const MINE = '_reads/' + DEV;
let mine = { e: [] };

export async function loadReading() {
  plans = (await getMeta('_plans')) || [];
  const recs = (await getPrefix('_reads/')) || [];
  mine = (await getMeta(MINE)) || { e: [] };
  const evs = recs.flatMap(r => (r && r.e) || []);
  logs = {};
  for (const [k, d, s] of evs) if (s > 0) (logs[k] ||= []).push(d);
  for (const [k, d, s] of evs) if (s < 0 && logs[k]) { const i = logs[k].indexOf(d); if (i >= 0) logs[k].splice(i, 1); }
  for (const k in logs) logs[k].sort();
  emit('reading');
}
async function addEvents(list) {               // list: [[chapKey, date, +1|-1], ...]
  mine.e.push(...list);
  for (const [k, d, s] of list) {
    if (s > 0) { (logs[k] ||= []).push(d); logs[k].sort(); }
    else if (logs[k]) { const i = logs[k].lastIndexOf(d); if (i >= 0) logs[k].splice(i, 1); }
  }
  await putMeta(MINE, mine);
  emit('reading');
}
export const readOn = (k, d) => (logs[k] || []).includes(d);
export const logRead = (keys, d = today()) => addEvents(keys.map(k => [k, d, 1]));
export const unlogRead = (keys, d = today()) => addEvents(keys.filter(k => readOn(k, d)).map(k => [k, d, -1]));
const savePlans = () => putMeta('_plans', plans);
export async function restorePlan(p) {           // Trash → Restore
  if (!plans.some(x => x.id === p.id)) { plans.push(p); await savePlans(); }
  if (!$('#reading').hidden) render();
}

// Which days of a plan are done: each chapter's n-th appearance needs n reads since the start.
function planState(p) {
  const left = {};
  for (const k of new Set(p.days.flat())) left[k] = (logs[k] || []).filter(d => d >= p.start).length;
  const chapSince = k => (logs[k] || []).some(d => d >= p.start);
  // each entry read or not; a part also counts once its whole chapter was read
  const got = p.days.map(day => day.map(k => left[k]-- > 0 || (PART.test(k) && chapSince(base(k)))));
  const done = got.map(d => d.every(Boolean));
  const idx = Math.min(p.days.length - 1, dayNum(today()) - dayNum(p.start));
  const behind = idx < 0 ? 0 : done.slice(0, idx).filter(x => !x).length;
  return { got, done, idx, behind, pct: Math.round(100 * done.filter(Boolean).length / p.days.length) };
}
function streak() {
  const days = new Set(Object.values(logs).flat());
  let n = 0, d = today();
  if (!days.has(d)) d = addDays(d, -1);           // today not read yet: the streak still counts through yesterday
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
const readToday = () => ALL.filter(k => readOn(k, today()));
function lastRead() {
  let best = null;
  for (const [k, ds] of Object.entries(logs)) if (IDX[k]) for (const d of ds) if (!best || d > best[1] || (d === best[1] && ALL.indexOf(k) > ALL.indexOf(best[0]))) best = [k, d];
  return best;
}

// ---- read prompt: dwell time on each chapter, then its end scrolled up to near the top of the screen
const dwell = {}, ended = new Set(), declined = new Set();   // 'JHN.3 2026-12-23': "Not yet" (asked again another day)
let asking = null;
function askRead(k) {
  let bar = $('#askRead');
  if (!k) { asking = null; if (bar) bar.hidden = true; return; }
  if (asking === k) return;
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'askRead'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Mark as read?');
    document.body.appendChild(bar);
    bar.onclick = async e => {
      const b = e.target.closest('button'), k = asking; if (!b || !k) return;
      askRead(null);
      if (b.dataset.ar === 'yes') { if (!readOn(k, today())) await logRead([k]); toast(`${label(k)} marked as read`); }
      else declined.add(k + ' ' + today());
    };
  }
  asking = k; bar.hidden = false;
  bar.innerHTML = `<span>Finished <b>${label(k)}</b>?</span><button class="rtgo" data-ar="yes">✓ Mark as read</button><button data-ar="no">Not yet</button>`;
}
setInterval(() => {
  if (document.hidden) return;
  if (document.body.matches('.sermontab, .viewtab')) return askRead(null);   // another tab covers the page
  if (localStorage.getItem('ib.autoLog') === '0') return askRead(null);
  const top = scroller.scrollTop, bot = top + scroller.clientHeight, H = bot - top;
  const endOf = p => (p.el.offsetTop + p.textEnd) * st.k;      // where the chapter's text ends
  if (asking) {                                                // logged elsewhere, back up in the chapter, or well into the next one
    const p = pages.find(p => chapKey(p.b, p.c) === asking), y = p && endOf(p);
    if (run || readOn(asking, today()) || !p || y > bot || y < top - 1.5 * H) askRead(null);
  }
  for (const p of pages) {
    const y0 = p.el.offsetTop * st.k, y1 = (p.el.offsetTop + p.el.offsetHeight) * st.k;
    const seen = Math.min(y1, bot) - Math.max(y0, top);       // only the chapter you're looking at counts, not a sliver of the next one
    const k = chapKey(p.b, p.c), endY = endOf(p);
    if (seen >= Math.min(0.35 * H, 0.8 * (y1 - y0))) dwell[k] = (dwell[k] || 0) + 1;
    if (endY > top && endY < bot) ended.add(k);                // its end was on screen (not jumped over)
    const past = endY < top + 0.2 * H && endY > top - H;       // nearly all of it has scrolled off the top
    const stuck = p === pages[pages.length - 1] && endY < bot && bot > scroller.scrollHeight - 4;   // Revelation 22: nothing below to scroll to
    const need = Math.min(120, Math.max(15, weight(k) / 5.5 / 250 * 60 * 0.4));   // 40% of reading time at 250 wpm
    if ((past || stuck) && ended.has(k) && dwell[k] >= need && !run && !readOn(k, today()) && !declined.has(k + ' ' + today())) askRead(k);   // the plan bar has its own ✓
  }
}, 1000);

// ---- panel
let tab = localStorage.getItem('ib.readTab') || 'today', openBook = null, logDate = null;
let openPlan = null, openDays = new Set(), planFilter = 'all', jumpToday = false;   // the plan page (Plans tab)
export const openReading = () => { show('reading'); render(); };      // tabs.js
$('#readBtn').onclick = () => { const on = $('#reading').hidden; show('reading', on); if (on) { show('stuff', false); render(); } };
$('#stuffBtn').addEventListener('click', () => show('reading', false));   // both are left-side drawers
document.querySelectorAll('#readTabs [data-rt]').forEach(b => b.onclick = () => { tab = b.dataset.rt; localStorage.setItem('ib.readTab', tab); openBook = null; openPlan = null; render(); });
on('reading', () => { if (!$('#reading').hidden) render(); });
on('synced', keys => { if (keys.some(k => k === '_plans' || k.startsWith('_reads/'))) loadReading(); });

const go = k => { const [b, c] = IDX[base(k)], m = PART.exec(k); open(b, c, m ? +m[2] : undefined); if (closesOnGo('reading')) show('reading', false); };
// since: a plan's start date. Unchecking removes your latest read of that chapter since then.
const chapRow = (k, checked, extra = '', since = '') => `<div class="srow"><input type="checkbox" class="rchk" data-k="${k}" data-since="${since}" ${checked ? 'checked' : ''} aria-label="Read ${label(k)}">
  <button class="sgo" data-go="${k}"><b>${label(k)}</b>${extra}</button></div>`;

// Log an entry as read today; ticking the last part of a chapter also logs the chapter (so Progress counts it).
function tick(k) {
  const m = PART.exec(k), whole = m && +m[3] === verseLens(m[1]).at(-1)[0] ? [m[1]] : [];
  return logRead([k, ...whole].filter(x => !readOn(x, today())));
}

// ---- "Read today": open the day's chapters one after another, with a bar to tick each and move on.
// Covers missed days first, then today; if today is done, the next day ahead.
let run = null;              // {pid, keys, i}
function dueKeys(p) {
  const ps = planState(p), out = [];
  if (ps.idx < 0) return out;
  const upTo = Math.min(ps.idx, p.days.length - 1);
  for (let i = 0; i <= upTo; i++) p.days[i].forEach((k, j) => { if (!ps.got[i][j]) out.push(k); });
  if (!out.length) { const n = ps.done.findIndex((d, i) => !d && i > ps.idx); if (n >= 0) p.days[n].forEach((k, j) => { if (!ps.got[n][j]) out.push(k); }); }
  return out;
}
function startRun(pid) {
  const p = plans.find(x => x.id === pid), keys = p && dueKeys(p);
  if (!keys || !keys.length) { toast('Nothing left to read in this plan right now.'); return; }
  run = { pid, keys, i: 0 }; go(keys[0]); drawRun();
}
function drawRun() {
  let bar = $('#rtBar');
  if (!run) { if (bar) bar.hidden = true; return; }
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'rtBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Reading plan');
    document.body.appendChild(bar);
    bar.onclick = async e => {
      const b = e.target.closest('button'); if (!b || !run) return;
      if (b.dataset.rt === 'x') { run = null; return drawRun(); }
      if (b.dataset.rt === 'prev') { run.i = Math.max(0, run.i - 1); go(run.keys[run.i]); return drawRun(); }
      if (b.dataset.rt === 'open') { go(run.keys[run.i]); return; }
      const k = run.keys[run.i];
      if (!readOn(k, today())) await tick(k);
      if (run.i + 1 < run.keys.length) { run.i++; go(run.keys[run.i]); drawRun(); }
      else { const p = plans.find(x => x.id === run.pid); run = null; drawRun(); toast(`Done for today${p ? `: ${p.name}` : ''}. Well done!`); }
    };
  }
  const p = plans.find(x => x.id === run.pid), k = run.keys[run.i], last = run.i + 1 === run.keys.length, read = readOn(k, today());
  bar.hidden = false;
  bar.innerHTML = `<button class="rtx" data-rt="prev" ${run.i ? '' : 'disabled'} aria-label="Previous reading">‹</button>
    <button class="rtinfo" data-rt="open" title="Go back to this reading"><span class="fine">${esc(p ? p.name : 'Plan')} · ${run.i + 1} of ${run.keys.length}</span><b>${label(k)}</b></button>
    <button class="rtgo" data-rt="next">${read ? (last ? '✓ Finish' : 'Next ›') : (last ? '✓ Read, finish' : '✓ Read, next ›')}</button>
    <button class="rtx" data-rt="x" aria-label="Stop">✕</button>`;
}
on('reading', () => { if (run) drawRun(); });

function render() {
  document.querySelectorAll('#readTabs [data-rt]').forEach(b => b.classList.toggle('on', b.dataset.rt === tab));
  const el = $('#rlistR');
  el.innerHTML = tab === 'today' ? renderToday() : tab === 'plans' ? renderPlans() : tab === 'stats' ? renderStats() : renderProgress();
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  el.querySelectorAll('.rchk').forEach(c => c.onchange = () => {
    const k = c.dataset.k, m = PART.exec(k);
    const whole = m && +m[3] === verseLens(m[1]).at(-1)[0] ? [m[1]] : [];
    if (c.checked) return tick(k);
    const d = (logs[k] || []).filter(x => x >= (c.dataset.since || today())).pop();
    if (d) unlogRead([k, ...whole], d);
    else if (m && (logs[m[1]] || []).some(x => x >= (c.dataset.since || today()))) toast(`The whole of ${label(m[1])} is logged as read. Untick it under Progress to undo.`);
    else render();
  });
  wire(el);
  if (jumpToday) { jumpToday = false; const t = el.querySelector('.pday.today') || el.querySelector('.pday.late'); if (t) t.scrollIntoView({ block: 'center' }); }
}

// ---- one plan, day by day: look back (done / missed) and ahead
const kpi = (n, l) => `<div class="kpi"><b>${n}</b><span>${l}</span></div>`;
const longDay = d => new Date(d + 'T12:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
function renderPlan(p) {
  const ps = planState(p), n = p.days.length, end = addDays(p.start, n - 1);
  const chLeft = p.days.flat().filter((_, j) => !ps.got.flat()[j]).length, total = p.days.flat().length;
  const doneN = ps.done.filter(Boolean).length;
  const dayNo = ps.idx < 0 ? 0 : Math.min(ps.idx + 1, n);
  let h = `<h4 class="phead"><button class="mini" data-pback>‹ All plans</button> <span>${esc(p.name)}</span></h4>
    <p class="fine">${esc(KINDS[p.kind] || 'Plan')} · ${nice(p.start)}${p.start.slice(0, 4) !== end.slice(0, 4) ? ', ' + p.start.slice(0, 4) : ''} to ${nice(end)}, ${end.slice(0, 4)}</p>
    <div class="kpis">${kpi(ps.idx < 0 ? 'Not yet' : `${dayNo}<small>/${n}</small>`, ps.idx < 0 ? `Starts ${nice(p.start)}` : 'Day')}${kpi(ps.pct + '%', `${doneN} of ${n} days done`)}${kpi(ps.behind, ps.behind === 1 ? 'Day behind' : 'Days behind')}${kpi(chLeft, `of ${total} left`)}</div>
    <div class="rbar"><i style="width:${ps.pct}%"></i></div>
    ${ps.idx >= 0 && !ps.done.every(Boolean) ? `<button class="rtstart" data-prun="${p.id}">▶ ${ps.done[Math.min(ps.idx, n - 1)] && !ps.behind ? 'Read ahead' : ps.behind ? 'Read today (missed days first)' : 'Read today'}</button>` : ''}
    <div class="pacts">${ps.behind ? `<button class="mini" data-shift="${p.id}">Catch up: move the plan so the next unread day is today</button>` : ''}
      <button class="mini" data-pjump>Jump to today</button><button class="mini" data-pren>Rename</button>
      <label class="mini">Start <input type="date" data-pstart value="${p.start}"></label>
      <button class="mini" data-pdel="${p.id}">Delete plan</button></div>
    <div class="pfil" role="group" aria-label="Show days">${[['all', 'All days'], ['left', 'Not done'], ['late', 'Missed'], ['ahead', 'Coming up'], ['done', 'Done']]
      .map(([k, v]) => `<button class="kchip${planFilter === k ? ' on' : ''}" data-pfil="${k}">${v}</button>`).join('')}</div>`;
  let month = '', shown = 0;
  for (let i = 0; i < n; i++) {
    const d = addDays(p.start, i), done = ps.done[i], isToday = i === ps.idx, late = !done && i < ps.idx, ahead = i > ps.idx;
    if (planFilter === 'left' && done || planFilter === 'late' && !late || planFilter === 'ahead' && !ahead || planFilter === 'done' && !done) continue;
    const m = d.slice(0, 7);
    if (m !== month) { month = m; h += `<div class="pmonth">${new Date(d + 'T12:00').toLocaleDateString([], { month: 'long', year: 'numeric' })}</div>`; }
    const st = done ? ['✓', 'Done'] : isToday ? ['●', 'Today'] : late ? ['!', 'Missed'] : ['○', 'Coming up'];
    const part = ps.got[i].filter(Boolean).length;
    const open = openDays.has(i) || (isToday && !openDays.has(-1 - i));
    h += `<details class="pday${done ? ' done' : ''}${isToday ? ' today' : ''}${late ? ' late' : ''}" data-day="${i}"${open ? ' open' : ''}>
      <summary><span class="pst" title="${st[1]}">${st[0]}</span><span class="pdn">Day ${i + 1}</span><span class="pdd">${isToday ? 'Today' : longDay(d)}</span>
      <span class="pdc">${p.days[i].map(label).join(', ')}</span>${!done && part ? `<span class="fine">${part}/${p.days[i].length}</span>` : ''}</summary>
      ${p.days[i].map((k, j) => chapRow(k, ps.got[i][j], p.why[k] ? ` <span class="fine">v${p.why[k]}</span>` : '', p.start)).join('')}</details>`;
    shown++;
  }
  if (!shown) h += '<p class="fine">No days here.</p>';
  return h;
}

function renderToday() {
  const s = streak(), t = readToday(), lr = lastRead();
  let h = `<p class="rstat"><b>${s}</b> day streak · <b>${t.length}</b> chapter${t.length === 1 ? '' : 's'} today</p>`;
  if (!plans.length) h += `<p class="fine">No reading plan yet. <button class="mini" data-newplan>Start a plan</button></p>`;
  for (const p of plans) {
    const ps = planState(p);
    h += `<h4><button class="popen" data-popen="${p.id}" title="See the whole plan: past and upcoming days">${esc(p.name)} <span class="fine">${ps.idx < 0 ? `starts ${nice(p.start)}` : `day ${Math.min(ps.idx + 1, p.days.length)} of ${p.days.length} · ${ps.pct}%`}</span> <span class="pmore">Whole plan ›</span></button></h4>`;
    if (ps.idx < 0) continue;
    if (ps.done.every(Boolean)) { h += '<p class="fine">Finished. Well done!</p>'; continue; }
    h += `<button class="rtstart" data-prun="${p.id}">▶ ${ps.done[ps.idx] && !ps.behind ? 'Read ahead' : 'Read today'}</button>`;
    const dayRows = i => p.days[i].map((k, j) => chapRow(k, ps.got[i][j], p.why[k] ? ` <span class="fine">v${p.why[k]}</span>` : '', p.start)).join('');
    if (ps.behind) {
      const late = ps.done.slice(0, ps.idx).map((d, i) => d ? -1 : i).filter(i => i >= 0);
      h += `<p class="fine">${ps.behind} day${ps.behind === 1 ? '' : 's'} behind. <button class="mini" data-shift="${p.id}">Move the plan so the next unread day is today</button></p>`;
      for (const i of late.slice(0, 3)) h += `<div class="rday">Day ${i + 1} · ${nice(addDays(p.start, i))}</div>` + dayRows(i);
      if (late.length > 3) h += `<p class="fine">…and ${late.length - 3} more.</p>`;
    }
    if (ps.idx < p.days.length) h += `<div class="rday">Today · day ${ps.idx + 1}</div>` + dayRows(ps.idx);
    const next = ps.done.findIndex((d, i) => !d && i > ps.idx);
    if (ps.done[ps.idx] && next > 0) h += `<div class="rday">Read ahead · day ${next + 1}</div>` + dayRows(next);
  }
  if (lr) {
    const i = ALL.indexOf(lr[0]);
    if (i + 1 < ALL.length) h += `<h4>Continue reading</h4><div class="srow"><button class="sgo" data-go="${ALL[i + 1]}"><b>${label(ALL[i + 1])}</b> <span class="fine">after ${label(lr[0])} (${nice(lr[1])})</span></button></div>`;
  }
  if (t.length) h += '<h4>Read today</h4>' + t.map(k => chapRow(k, true)).join('');
  return h;
}

function renderPlans() {
  const cur = plans.find(x => x.id === openPlan);
  if (cur) return renderPlan(cur);
  let h = plans.length ? '<h4>Your plans</h4>' : '';
  for (const p of plans) {
    const ps = planState(p), end = addDays(p.start, p.days.length - 1);
    const now = ps.idx < 0 ? `Starts ${nice(p.start)}` : ps.done.every(Boolean) ? 'Finished' : `Day ${Math.min(ps.idx + 1, p.days.length)} of ${p.days.length}`;
    h += `<button class="pcard" data-popen="${p.id}"><span class="pcn">${esc(p.name)}</span><span class="pcm">›</span>
      <span class="fine">${now} · ${ps.pct}% done${ps.behind ? ` · <b class="pbehind">${ps.behind} behind</b>` : ''} · ends ${nice(end)}, ${end.slice(0, 4)}</span>
      <span class="rbar"><i style="width:${ps.pct}%"></i></span></button>`;
  }
  h += `${plans.length ? '<details class="pnew"><summary>+ New plan</summary>' : '<h4>New plan</h4>'}<div class="rform">
    <label>Kind <select id="rpKind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label data-for="custom">Read <select id="rpScope">${Object.entries(SCOPES).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
    <div data-for="books" class="rpbooks"><button class="mini" id="rpBooks">Choose books…</button> <span class="fine" id="rpBooksSum"></span></div>
    <label data-for="topic">Topic <input id="rpTopic" placeholder="prayer, God's faithfulness, forgiveness…"></label>
    <div data-for="pace" class="rppace"><span class="fine">Set the pace by</span>
      <label class="rpby"><input type="radio" name="rpBy" value="days" checked> Total days</label>
      <label class="rpby"><input type="radio" name="rpBy" value="per"> Chapters a day</label></div>
    <label data-for="days">Days <input id="rpDays" type="number" min="1" max="2000" value="365"></label>
    <label data-for="per">Chapters a day <input id="rpPer" type="number" min="0.05" max="50" step="any"></label>
    <p class="fine rpcalc" data-for="pace" id="rpCalc"></p>
    <label>Start <input id="rpStart" type="date" value="${today()}"></label>
    <label>Name (optional) <input id="rpName"></label>
    <button id="rpGo">Start plan</button>
    <p class="fine" id="rdStatus"></p>
    <p class="fine">Pick whether you set the total days or the chapters a day; the other is worked out for you. Slower than a chapter a day (under 1, e.g. 0.5 = half a chapter a day, or more days than chapters) splits chapters into parts at verse breaks.</p>
    <p class="fine">Topic plans use the Meaning search on this device (no internet AI): they pick the chapters that best match your words and put them in Bible order. The verse shown beside each chapter is the best match. Results are a starting point, not a curated study.</p></div>${plans.length ? '</details>' : ''}`;
  return h;
}

function renderProgress() {
  const counts = ALL.map(k => (logs[k] || []).length), pass = Math.min(...counts) + 1;
  const inPass = keys => keys.filter(k => (logs[k] || []).length >= pass).length;
  const pct = keys => Math.round(100 * inPass(keys) / keys.length);
  const ot = ALL.filter(k => IDX[k][0] < NT_START), nt = ALL.filter(k => IDX[k][0] >= NT_START);
  let h = `<p class="rstat">Read-through <b>${pass}</b>: whole Bible <b>${pct(ALL)}%</b> · OT ${pct(ot)}% · NT ${pct(nt)}%</p>
    <label class="fine">Log chapters for <input type="date" id="rLogDate" value="${logDate || today()}"></label>`;
  if (openBook != null) {
    const keys = B[openBook].ch.map((_, c) => chapKey(openBook, c)), d = logDate || today();
    h += `<h4><button class="mini" data-back>‹ All books</button> ${esc(B[openBook].name)}</h4><p class="fine">Tap a chapter to log it for ${nice(d)}; tap again to undo. The number is how many times you've read it.</p><div class="rgrid">`;
    h += keys.map((k, c) => { const n = (logs[k] || []).length; return `<button class="rch${readOn(k, d) ? ' on' : ''}" data-tog="${k}" style="--n:${Math.min(n, 4)}">${c + 1}${n ? `<sub>${n}</sub>` : ''}</button>`; }).join('');
    h += `</div><button class="mini" data-allbook>Log the whole book for ${nice(d)}</button>`;
  } else {
    const bookBtn = (b, i) => { const p = pct(b.ch.map((_, c) => chapKey(i, c))); return `<button class="rbook" data-book="${i}"><span>${esc(b.name)}</span><span class="fine">${p}%</span><span class="rbar"><i style="width:${p}%"></i></span></button>`; };
    h += `<h4>Old Testament</h4><div class="rbooks">${B.slice(0, NT_START).map(bookBtn).join('')}</div>`;
    h += `<h4>New Testament</h4><div class="rbooks">${B.slice(NT_START).map((b, i) => bookBtn(b, i + NT_START)).join('')}</div>`;
    h += `<h4>Bring in your BibleTracker history</h4><p class="fine">In BibleTracker, use <i>Export backup</i>, then pick that file here. Each read keeps its date. Doing it twice won't double anything.</p>
      <label class="btn">Import BibleTracker backup…<input id="rImport" type="file" accept=".json,application/json" hidden></label>`;
  }
  return h;
}

// ---- Stats (like BibleTracker's): read-throughs, chapters per week/month/year, calendar, streaks, pace,
// and books by how long since you read them. Counts whole chapters (parts of chapters count toward days read).
let statUnit = localStorage.getItem('ib.statUnit') || 'month';
function renderStats() {
  const t = today(), chapLogs = ALL.map(k => logs[k] || []), dates = chapLogs.flat();
  const allDays = [...new Set(Object.values(logs).flat())].sort();
  let best = 0, run = 0;
  allDays.forEach((d, i) => { run = i && dayNum(d) - dayNum(allDays[i - 1]) === 1 ? run + 1 : 1; best = Math.max(best, run); });
  const since = n => dates.filter(d => dayNum(t) - dayNum(d) < n).length;
  const last30 = since(30), pace = last30 / 30, year = dates.filter(d => d.slice(0, 4) === t.slice(0, 4)).length;
  const days30 = allDays.filter(d => dayNum(t) - dayNum(d) < 30).length;
  let h = `<div class="kpis">${kpi(streak(), 'Day streak')}${kpi(best, 'Best streak')}${kpi(dates.length.toLocaleString(), 'Chapters logged')}${kpi(year, 'This year')}${kpi(days30 + '/30', 'Days read (30 days)')}${kpi(pace >= 0.95 ? pace.toFixed(1) : pace.toFixed(2), 'Chapters a day (30 days)')}</div>`;

  // Read-throughs: OT / NT / whole Bible for read 1, 2, 3...
  const cnt = ALL.map(k => (logs[k] || []).length), maxPass = Math.min(6, Math.max(2, ...cnt));
  const groups = [['Old Testament', k => IDX[k][0] < NT_START], ['New Testament', k => IDX[k][0] >= NT_START], ['Whole Bible', () => true]];
  h += `<h4>Read-throughs</h4><div class="scard"><table class="stbl"><tr><th></th>${Array.from({ length: maxPass }, (_, i) => `<th>Read ${i + 1}</th>`).join('')}</tr>`;
  for (const [name, f] of groups) {
    const ks = ALL.filter(f);
    h += `<tr><td>${name} <span class="fine">(${ks.length})</span></td>${Array.from({ length: maxPass }, (_, i) => { const n = ks.filter(k => (logs[k] || []).length > i).length; return `<td>${n}<span class="fine"> ${Math.round(100 * n / ks.length)}%</span></td>`; }).join('')}</tr>`;
  }
  h += '</table>';
  const pass = Math.min(...cnt) + 1, left = cnt.filter(n => n < pass).length;
  h += `<p class="fine">${left ? (pace > 0 ? `At your pace over the last 30 days, read-through ${pass} would be done around <b>${nice(addDays(t, Math.ceil(left / pace)))}${dayNum(addDays(t, Math.ceil(left / pace))) - dayNum(t) > 365 ? ', ' + addDays(t, Math.ceil(left / pace)).slice(0, 4) : ''}</b> (${left} chapters to go).` : `${left} chapters to go in read-through ${pass}.`) : ''}</p></div>`;

  // Chapters per week / month / year
  const per = {}, key = d => statUnit === 'year' ? d.slice(0, 4) : statUnit === 'month' ? d.slice(0, 7) : addDays(d, -new Date(d + 'T12:00').getDay());
  for (const d of dates) per[key(d)] = (per[key(d)] || 0) + 1;
  let bars = [];
  if (statUnit === 'year') { const ys = Object.keys(per).sort(); const y0 = +(ys[0] || t.slice(0, 4)); for (let y = Math.max(y0, +t.slice(0, 4) - 11); y <= +t.slice(0, 4); y++) bars.push([String(y), String(y)]); }
  else if (statUnit === 'month') { for (let i = 11; i >= 0; i--) { const x = new Date(+t.slice(0, 4), +t.slice(5, 7) - 1 - i, 1); const k = `${x.getFullYear()}-${pad(x.getMonth() + 1)}`; bars.push([k, x.toLocaleDateString([], { month: 'short' })]); } }
  else { const w0 = key(t); for (let i = 11; i >= 0; i--) { const k = addDays(w0, -7 * i); bars.push([k, nice(k)]); } }
  const peak = Math.max(1, ...bars.map(([k]) => per[k] || 0));
  h += `<h4>Chapters per <span class="seg small">${['week', 'month', 'year'].map(u => `<button data-unit="${u}" class="${u === statUnit ? 'on' : ''}">${u[0].toUpperCase() + u.slice(1)}</button>`).join('')}</span></h4>
    <div class="scard"><div class="sbars">${bars.map(([k, l]) => { const n = per[k] || 0; return `<div class="sbar" title="${n} chapter${n === 1 ? '' : 's'}"><span>${n || ''}</span><i style="height:${(100 * n / peak).toFixed(0)}%"></i><small>${l}</small></div>`; }).join('')}</div></div>`;

  // Calendar: the last 26 weeks, one square a day, darker = more chapters
  const perDay = {}; for (const d of Object.values(logs).flat()) perDay[d] = (perDay[d] || 0) + 1;
  const end = addDays(t, 6 - new Date(t + 'T12:00').getDay()), start = addDays(end, -26 * 7 + 1);
  let cal = '';
  for (let i = 0; i < 26 * 7; i++) { const d = addDays(start, i), n = perDay[d] || 0, lv = d > t ? -1 : n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : 3; cal += `<i class="lv${lv}" title="${nice(d)}: ${n} read${n === 1 ? '' : 's'}"></i>`; }
  h += `<h4>Last 6 months</h4><div class="scard"><div class="scal">${cal}</div><p class="fine scalkey">Less <i class="lv0"></i><i class="lv1"></i><i class="lv2"></i><i class="lv3"></i> More</p></div>`;

  // Longest since read
  const books = B.map((b, i) => { let last = null; for (let c = 0; c < b.ch.length; c++) { const d = (logs[chapKey(i, c)] || []).at(-1); if (d && (!last || d > last)) last = d; } return { i, last }; })
    .sort((a, z) => (a.last || '') < (z.last || '') ? -1 : (a.last || '') > (z.last || '') ? 1 : a.i - z.i);
  h += `<h4>Longest since read</h4><div class="scard slong">${books.map(({ i, last }) => `<button class="rbook" data-sbook="${i}"><span>${esc(B[i].name)}</span><span class="fine">${last ? `${dayNum(t) - dayNum(last)} d · ${nice(last)}` : 'Never'}</span></button>`).join('')}</div>`;
  return h;
}

function wire(el) {
  el.querySelectorAll('[data-unit]').forEach(b => b.onclick = () => { statUnit = b.dataset.unit; localStorage.setItem('ib.statUnit', statUnit); render(); });
  el.querySelectorAll('[data-sbook]').forEach(b => b.onclick = () => { tab = 'progress'; openBook = +b.dataset.sbook; render(); });
  const q = s => el.querySelector(s);
  el.querySelectorAll('[data-newplan],[data-today]').forEach(b => b.onclick = () => { tab = b.hasAttribute('data-today') ? 'today' : 'plans'; render(); });
  // plan page
  el.querySelectorAll('[data-popen]').forEach(b => b.onclick = () => {
    openPlan = b.dataset.popen; openDays = new Set(); planFilter = 'all'; jumpToday = true;
    tab = 'plans'; localStorage.setItem('ib.readTab', tab); render();
  });
  el.querySelectorAll('[data-prun]').forEach(b => b.onclick = () => startRun(b.dataset.prun));
  if (q('[data-pback]')) q('[data-pback]').onclick = () => { openPlan = null; render(); };
  if (q('[data-pjump]')) q('[data-pjump]').onclick = () => { planFilter = 'all'; jumpToday = true; render(); };
  el.querySelectorAll('[data-pfil]').forEach(b => b.onclick = () => { planFilter = b.dataset.pfil; render(); });
  el.querySelectorAll('details.pday').forEach(d => d.ontoggle = () => {
    const i = +d.dataset.day;   // today's day starts open; remember closing it as -1 - i
    if (d.open) { openDays.add(i); openDays.delete(-1 - i); } else { openDays.delete(i); if (d.classList.contains('today')) openDays.add(-1 - i); }
  });
  if (q('[data-pren]')) q('[data-pren]').onclick = async () => {
    const p = plans.find(x => x.id === openPlan), n = await ask('Plan name:', { input: p.name });
    if (n && n.trim()) { p.name = n.trim(); await savePlans(); render(); }
  };
  if (q('[data-pstart]')) q('[data-pstart]').onchange = async e => {
    const p = plans.find(x => x.id === openPlan);
    if (!e.target.value) return;
    p.start = e.target.value; await savePlans(); render();
  };
  el.querySelectorAll('[data-shift]').forEach(b => b.onclick = async () => {
    const p = plans.find(x => x.id === b.dataset.shift), ps = planState(p), first = ps.done.findIndex(d => !d);
    p.start = addDays(today(), -first); await savePlans(); render();
  });
  el.querySelectorAll('[data-pdel]').forEach(b => b.onclick = async () => {
    const p = plans.find(x => x.id === b.dataset.pdel);
    if (!(await ask(`Delete the plan "${p.name}"? Your reading log stays, and the plan can be restored from My Stuff → Trash for 30 days.`, { ok: 'Delete' }))) return;
    await toTrash('plan', `Reading plan: ${p.name}`, {}, { plan: p });
    plans = plans.filter(x => x !== p); if (openPlan === p.id) openPlan = null; await savePlans(); render();
  });
  if (q('#rpKind')) {
    // Pace: you set total days or chapters a day; the other is worked out from how many chapters the plan has.
    const by = () => (el.querySelector('[name="rpBy"]:checked') || {}).value || 'days';
    const total = () => {
      const k = q('#rpKind').value, sc = q('#rpScope').value;
      if (k === 'topic') return 0;
      if (k !== 'custom') return ALL.length;
      return sc === 'books' ? [...picked].reduce((s, b) => s + B[b].ch.length, 0) : SCOPES[sc][1]().length;
    };
    const calc = () => {
      const k = q('#rpKind').value, T = total(), d = q('#rpDays'), p = q('#rpPer');
      d.readOnly = p.readOnly = false;
      if (k === 'topic' || !T) { q('#rpCalc').textContent = k === 'custom' && q('#rpScope').value === 'books' ? 'Choose some books first.' : ''; return; }
      let days;
      if (by() === 'days') { days = Math.max(1, Math.min(2000, Math.round(+d.value || 0))) || 365; p.value = +(T / days).toFixed(2); p.readOnly = true; }
      else { const per = Math.max(0.05, +p.value || 1); days = Math.min(2000, Math.ceil(T / per)); d.value = days; d.readOnly = true; }
      const end = addDays(q('#rpStart').value || today(), days - 1);
      q('#rpCalc').innerHTML = `<b>${T.toLocaleString()}</b> chapters · <b>${days}</b> day${days === 1 ? '' : 's'} · about <b>${+(T / days).toFixed(2)}</b> a day · ends ${nice(end)}${dayNum(end) - dayNum(today()) > 300 ? ', ' + end.slice(0, 4) : ''}`;
    };
    const sync = () => {
      const k = q('#rpKind').value, sc = q('#rpScope').value;
      const pace = k !== 'topic';
      // Topic plans keep both boxes (days, and chapters a day = how many it finds per day); the rest pick one.
      const showIf = { custom: k === 'custom', books: k === 'custom' && sc === 'books', topic: k === 'topic', pace, days: true, per: true };
      el.querySelectorAll('[data-for]').forEach(l => l.hidden = !showIf[l.dataset.for]);
      if (k === 'topic' && q('#rpDays').value === '365') q('#rpDays').value = 30;
      if (k !== 'topic' && q('#rpDays').value === '30') q('#rpDays').value = 365;
      calc();
    };
    const bookSum = () => {
      const n = picked.size, ch = [...picked].reduce((s, b) => s + B[b].ch.length, 0);
      q('#rpBooksSum').textContent = n ? `${n} book${n === 1 ? '' : 's'}, ${ch} chapters: ${[...picked].sort((a, b) => a - b).slice(0, 6).map(b => B[b].name).join(', ')}${n > 6 ? '…' : ''}` : 'None chosen yet';
    };
    q('#rpBooks').onclick = () => pickBooks(() => { bookSum(); calc(); });
    q('#rpKind').onchange = q('#rpScope').onchange = sync;
    el.querySelectorAll('[name="rpBy"]').forEach(r => r.onchange = calc);
    q('#rpDays').oninput = q('#rpPer').oninput = q('#rpStart').onchange = calc;
    bookSum(); sync();
    q('#rpGo').onclick = async () => {
      const topic = q('#rpKind').value === 'topic';
      const f = { kind: q('#rpKind').value, scope: q('#rpScope').value, books: [...picked].sort((a, b) => a - b),
        topic: q('#rpTopic').value, days: q('#rpDays').value, per: topic || by() === 'per' ? q('#rpPer').value : '', start: q('#rpStart').value, name: q('#rpName').value };
      q('#rpGo').disabled = true;
      try {
        await ready;
        const p = await buildPlan(f);
        plans.push(p); await savePlans();
        toast(`Started "${p.name}": ${p.days.length} days`);
        tab = 'today'; render();
      } catch (e) { $('#rdStatus').textContent = e.message; q('#rpGo').disabled = false; }
    };
  }
  if (q('#rLogDate')) q('#rLogDate').onchange = e => { logDate = e.target.value || null; render(); };
  el.querySelectorAll('[data-book]').forEach(b => b.onclick = () => { openBook = +b.dataset.book; render(); });
  if (q('[data-back]')) q('[data-back]').onclick = () => { openBook = null; render(); };
  el.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const d = logDate || today(); (readOn(b.dataset.tog, d) ? unlogRead : logRead)([b.dataset.tog], d); });
  if (q('[data-allbook]')) q('[data-allbook]').onclick = () => { const d = logDate || today(); logRead(B[openBook].ch.map((_, c) => chapKey(openBook, c)).filter(k => !readOn(k, d)), d); };
  if (q('#rImport')) q('#rImport').onchange = e => importTracker(e.target.files[0]);
}

// BibleTracker backup: {app: "bible-tracker", reads: {"Genesis 1": ["2025-01-02", ...]}}
async function importTracker(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data.reads !== 'object') throw new Error('This isn\'t a BibleTracker backup file.');
    const ev = [], bad = [];
    for (const [lbl, dates] of Object.entries(data.reads)) {
      const m = /^(.*\S)\s+(\d+)$/.exec(lbl), b = m ? findBook(m[1]) : -1;
      if (b < 0 || +m[2] < 1 || +m[2] > B[b].ch.length) { bad.push(lbl); continue; }
      for (const d of dates) if (/^\d{4}-\d\d-\d\d$/.test(d)) ev.push([chapKey(b, +m[2] - 1), d, 1]);
    }
    if (!(await ask(`Import ${ev.length} chapter reads from BibleTracker?${bad.length ? ` (${bad.length} entries not recognized: ${bad.slice(0, 3).join(', ')}…)` : ''} This replaces any earlier BibleTracker import.`, { ok: 'Import' }))) return;
    await putMeta('_reads/import', { e: ev, at: Date.now() });
    await loadReading();
    toast(`Imported ${ev.length} reads`);
  } catch (err) { ask('Import failed: ' + err.message, { alert: true }); }
}

// Settings checkbox
const auto = $('#autoLog');
auto.checked = localStorage.getItem('ib.autoLog') !== '0';
auto.onchange = () => localStorage.setItem('ib.autoLog', auto.checked ? '1' : '0');

const ready = loadReading();
