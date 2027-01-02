// The scrolling view: chapter pages stacked in #doc (scaled as one), zoom, and moving between chapters.
// Two modes: 'scroll' keeps a few chapters loaded around where you are and adds the next/previous one
// as you near an edge; 'page' shows one chapter at a time.
import { $, B, st, PAGE_W, MAX_W, GAP, prefs, on, emit, neighbor, refName, refShort, marginHidden } from './core.js';
import { ChapterPage, overlay } from './page.js';
import { readLine } from './readline.js';

export const scroller = $('#scroll');
const sizer = $('#sizer'), doc = $('#doc');
export const pages = [];                 // loaded pages, top to bottom
const KEEP = 5;                          // most chapters kept loaded in scroll mode
let current = null, gen = 0, extending = false;

// Room taken beside the page by the docked pen tools and the scroll strip (#stage's margins).
function beside() { const s = getComputedStyle($('#stage')); return parseFloat(s.marginLeft) + parseFloat(s.marginRight); }

export function layout() {
  // With a panel docked beside the page (Study, an open note), keep the size the text had before, so opening
  // one doesn't shrink everything: the page just scrolls sideways in the narrower space.
  const side = document.body.classList.contains('docked') || document.body.classList.contains('notedock');
  const fitW = side ? innerWidth - beside() - (scroller.offsetWidth - scroller.clientWidth) : scroller.clientWidth;
  // Margin hidden (top bar button): only the text column is shown, so it fills the width. Never larger than
  // the biggest normal scale, so a wide desktop doesn't get giant text.
  const hideM = marginHidden(), visW = hideM ? PAGE_W - 400 : PAGE_W, xw = hideM ? 0 : st.xw || 0;   // xw: other notebooks' margins beside the page (others.js)
  document.body.classList.toggle('nomargin', hideM);
  // Settings → Device & layout → Fit text to width (ib.fitText): with the margin hidden, no size cap.
  const cap = hideM && localStorage.getItem('ib.fitText') === '1' ? Infinity : MAX_W / PAGE_W;
  const fit = Math.min(fitW / visW, cap), oldK = st.k, top = scroller.scrollTop;
  st.k = fit * (st.lock ? 1 : st.zoom);
  doc.style.transform = `scale(${st.k})`;
  doc.style.setProperty('--ico', Math.max(40, 30 / st.k) + 'px');   // sticky notes stay tappable when zoomed out
  sizer.style.width = (visW + xw) * st.k + 'px';
  st.slide = !st.lock || xw > 0;                               // may the page be moved sideways?
  st.slideLine = xw > 0 && visW * st.k <= scroller.clientWidth + 2;   // only to see those margins: reading shouldn't drift sideways (ink.js)
  scroller.classList.toggle('xcols', xw > 0);
  sizer.style.height = doc.offsetHeight * st.k + 'px';
  if (oldK !== st.k && pages.length) scroller.scrollTop = top * st.k / oldK;   // keep your place when the scale changes
  scroller.classList.toggle('locked', st.lock);
  $('#zoomPct').textContent = Math.round((st.lock ? 1 : st.zoom) * 100) + '%';
  document.body.classList.toggle('zlock', st.lock);
  document.body.classList.toggle('mode-scroll', st.mode === 'scroll');
}
addEventListener('resize', () => layout());
// The top bar plus the tab strip hanging under it (tabs.js), when it shows.
function barSize() { const t = $('#tabs'); document.documentElement.style.setProperty('--barH', $('#bar').offsetHeight + (t && !t.hidden ? t.offsetHeight : 0) + 'px'); layout(); }
new ResizeObserver(barSize).observe($('#bar'));
on('barsize', barSize);
on('resized', () => layout());

export function setZoom(z, cx = scroller.clientWidth / 2, cy = scroller.clientHeight / 2) {
  if (st.lock) return;
  z = Math.min(5, Math.max(0.5, z));
  const px = (scroller.scrollLeft + cx - sizer.offsetLeft) / st.k;
  const py = (scroller.scrollTop + cy - sizer.offsetTop) / st.k;
  st.zoom = z;
  layout();
  scroller.scrollLeft = px * st.k + sizer.offsetLeft - cx;
  scroller.scrollTop = py * st.k + sizer.offsetTop - cy;
  clearTimeout(setZoom.t); setZoom.t = setTimeout(prefs, 500);
  emit('zoom');
}
export function setLock(lock) {
  const top = scroller.scrollTop / st.k;
  st.lock = lock; prefs();
  layout(); scroller.scrollLeft = 0; scroller.scrollTop = top * st.k;
}

// ---- saving (pages mark themselves dirty; saved together shortly after)
let saveTimer;
on('dirty', () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveAll, 400); });
export function saveAll() { clearTimeout(saveTimer); return Promise.all(pages.map(p => p.save())); }

// ---- pages
async function makePage(b, c) { const p = new ChapterPage(b, c); await p.load(); if (overlay.load) await overlay.load(p); return p; }
function insert(p, atStart) {
  const before = doc.offsetHeight;
  if (atStart) { doc.prepend(p.el); pages.unshift(p); } else { doc.append(p.el); pages.push(p); }
  p.render();
  if (overlay.draw) overlay.draw(p);
  layout();
  if (atStart) scroller.scrollTop += (doc.offsetHeight - before) * st.k;
}
async function unload(p) {
  await p.save();
  const i = pages.indexOf(p); if (i < 0) return;
  const above = p.el.offsetTop < (current ? current.el.offsetTop : 0);
  const h = p.el.offsetHeight + GAP;
  p.el.remove(); pages.splice(i, 1);
  layout();
  if (above) scroller.scrollTop -= h * st.k;
  emit('unload', p);
}
export const pageFor = (b, c) => pages.find(p => p.b === b && p.c === c);

function setCurrent(p) {
  if (p === current) return;
  current = p;
  st.b = p.b; st.c = p.c;
  localStorage.setItem('ib.pos', JSON.stringify({ b: p.b, c: p.c }));
  $('#nav').innerHTML = `<span class="full">${refName(p.b, p.c)}</span><span class="short">${refShort(p.b, p.c)}</span>`;
  document.title = `${window.SCRIBBLE_TEST ? 'TEST · ' : ''}${refName(p.b, p.c)} · Scribble`;
  emit('chapter', p);
}
export const currentPage = () => current;

// Which page is at the reading line (30 % down the screen)?
function pageAtLine() {
  const y = (scroller.scrollTop + scroller.clientHeight * 0.3) / st.k;
  let best = pages[0];
  for (const p of pages) if (p.el.offsetTop <= y) best = p;
  return best;
}

// Where you are: the chapter and verse at a line `frac` of the way down the screen.
export function here(frac = 0.15) {
  if (!pages.length) return null;
  const y = (scroller.scrollTop + Math.max(100, Math.min(scroller.clientHeight * frac, 140))) / st.k;   // jumps put a verse 90 px down
  let p = pages[0];
  for (const q of pages) if (q.el.offsetTop <= y) p = q;
  return { b: p.b, c: p.c, v: p.verseAt(y - p.el.offsetTop) };
}

// The verse you're reading, for Study: the one in the middle of the screen (user's habit). At the very top or bottom
// of the Bible the middle can't reach every verse, so the line slides toward the edge there. Right after a jump
// it's the verse you jumped to (shown near the top), until you scroll on.
let jumped = null;                                          // {p, v, y}
const inPage = p => scroller.scrollTop / st.k - p.el.offsetTop;
export function reading() {
  if (!pages.length) return null;
  if (jumped && pages.includes(jumped.p) && Math.abs(inPage(jumped.p) - jumped.y) * st.k < scroller.clientHeight * 0.12) return { b: jumped.p.b, c: jumped.p.c, v: jumped.v };
  jumped = null;
  const h = scroller.clientHeight, y = (scroller.scrollTop + readLine(scroller.scrollTop, h, scroller.scrollHeight - h)) / st.k;
  let p = pages[0];
  for (const q of pages) if (q.el.offsetTop <= y) p = q;
  return { b: p.b, c: p.c, v: p.verseAt(y - p.el.offsetTop) };
}

// Back: jumps (search, picker, references, bookmarks) remember where you were.
// Forward: undoes a Back, until you jump somewhere new.
const backStack = [], fwdStack = [];
export const backTo = () => backStack[backStack.length - 1] || null;
export const forwardTo = () => fwdStack[fwdStack.length - 1] || null;
function hop(from, to) {
  const h = from.pop(); if (!h) return;
  const at = current && here(); if (at) to.push(at);
  emit('back');
  open(h.b, h.c, h.v, { noHistory: true });
}
export const back = () => hop(backStack, fwdStack);
export const forward = () => hop(fwdStack, backStack);

// Tabs (tabs.js): where this screen is, and going back to such a place. y = scroll offset inside the chapter.
export function place() {
  if (!current || !pages.includes(current)) return null;
  return { b: current.b, c: current.c, v: here().v, y: Math.round(scroller.scrollTop / st.k - current.el.offsetTop), back: backStack.slice(), fwd: fwdStack.slice() };
}
export function setStacks(b = [], f = []) { backStack.splice(0, Infinity, ...b); fwdStack.splice(0, Infinity, ...f); emit('back'); }
export async function goPlace(t, before) {
  gen++;
  await saveAll();
  for (const old of pages.splice(0)) { old.el.remove(); emit('unload', old); }
  current = null;
  before();
  layout();
  await open(t.b, t.c, null, { noHistory: true, quiet: true });
  await scrollToY(t);
}
export async function scrollToY(t) {
  const p = pageFor(t.b, t.c);
  if (p && t.y != null) { scroller.scrollTop = (p.el.offsetTop + t.y) * st.k; await extend(); }
}

// Open a chapter (and optionally scroll to a verse). Reuses the page if it's already loaded.
export async function open(b, c, verse, opts = {}) {
  if (!opts.quiet) emit('beforeOpen');                 // a sermon tab steps aside for the passage
  if (!opts.noHistory && current) {
    const h = here();
    if (h && !(h.b === b && h.c === c && (!verse || verse === h.v))) { backStack.push(h); if (backStack.length > 50) backStack.shift(); fwdStack.length = 0; emit('back'); }
  }
  let p = pageFor(b, c);
  if (!p) {
    const my = ++gen;
    await saveAll();
    const np = await makePage(b, c);
    if (my !== gen) return;
    for (const old of pages.splice(0)) { old.el.remove(); emit('unload', old); }
    current = null;
    scroller.scrollTop = 0;
    insert(np, false);
    p = np;
  }
  setCurrent(p);
  scrollToPage(p, verse, true);
  // In scroll mode, load the neighbors first, then place the verse again (near the end of a chapter
  // the scroll would otherwise stop short until the next chapter exists).
  if (st.mode === 'scroll') { await extend(); scrollToPage(p, verse, false); }
  if (!opts.quiet) jumped = { p, v: verse || 1, y: inPage(p) };
}
function scrollToPage(p, verse, flash = true) {
  const sup = verse && p.verseEl(verse);
  if (sup) {
    scroller.scrollTop = Math.max(0, (p.el.offsetTop + p.vy[verse]) * st.k - 90);
    if (!flash) return;
    sup.classList.add('flash');
    setTimeout(() => sup.classList.remove('flash'), 1800);
  } else scroller.scrollTop = p.el.offsetTop * st.k;
}

export function step(d) {
  const n = neighbor(st.b, st.c, d);
  if (n) open(n.b, n.c, null, { noHistory: true });
}
on('marks', () => { for (const p of pages) p.renderMarks(); });

// Scroll mode: load the next/previous chapter when near an edge, and drop far-away ones.
async function extend() {
  if (st.mode !== 'scroll' || extending || !pages.length) return;
  extending = true;
  const my = gen;
  try {
    for (let guard = 0; guard < 4; guard++) {
      const room = scroller.clientHeight * 1.5;
      const bottomGap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      let did = false;
      if (bottomGap < room) {
        const last = pages[pages.length - 1], n = neighbor(last.b, last.c, 1);
        if (n) { const p = await makePage(n.b, n.c); if (my !== gen) return; insert(p, false); did = true; }
      }
      if (scroller.scrollTop < room) {
        const first = pages[0], n = neighbor(first.b, first.c, -1);
        if (n) { const p = await makePage(n.b, n.c); if (my !== gen) return; insert(p, true); did = true; }
      }
      if (!did) break;
    }
    while (pages.length > KEEP) {
      const ci = pages.indexOf(current);
      const far = ci > pages.length - 1 - ci ? pages[0] : pages[pages.length - 1];
      if (far === current || far.busy) break;
      await unload(far);
    }
  } finally { extending = false; }
}

let scrollRq = 0;
scroller.addEventListener('scroll', () => {
  if (scrollRq) return;
  scrollRq = requestAnimationFrame(() => {
    scrollRq = 0;
    if (!pages.length) return;
    setCurrent(pageAtLine());
    extend();
  });
});

export function setMode(m) {
  st.mode = m; prefs();
  const p = current, y = p ? scroller.scrollTop / st.k - p.el.offsetTop : 0;
  for (const old of pages.splice(0)) { old.save(); old.el.remove(); emit('unload', old); }
  current = null;
  layout();
  if (!p) return;
  open(p.b, p.c, null, { quiet: true }).then(() => { const q = pageFor(p.b, p.c); if (q) scroller.scrollTop = (q.el.offsetTop + y) * st.k; });
}

// Reload every page (e.g. after switching notebooks), staying at the same verse.
export async function reload() {
  const h = here();
  for (const old of pages.splice(0)) { await old.save(); old.el.remove(); emit('unload', old); }
  current = null;
  layout();
  if (h) await open(h.b, h.c, h.v, { noHistory: true, quiet: true });
}

// Page under a screen point (the gap below a page counts as that page).
export function pageAtPoint(clientY) {
  let best = pages[0];
  for (const p of pages) if (p.el.getBoundingClientRect().top <= clientY) best = p;
  return best;
}

on('theme', () => reload());   // ink colors depend on the theme
