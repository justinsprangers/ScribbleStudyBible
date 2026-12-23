// Intro tour: a step-through spotlight over the real controls, covering how to set Scribble up for your
// device (Tablet / Phone / Computer) and the screen options (top bar, pen tools, Study panel, paper and margin,
// highlighter, handedness, color key, top-bar buttons).
// Shows once on a new device (ib.tour unset and no saved reading position yet, so existing users never
// get it unasked), and again from Settings → Help & about → Replay tour (#tourBtn).
//   ib.tour   'pending' (new device, not finished yet) | 'done'
// How it works: the hole (.tourHole) sits over the target with a huge box-shadow that dims the rest; four
// blockers (.tourBlk) around it catch taps, so only the real control inside the hole (and the card) can be
// used. A rAF loop keeps everything on the target while things scroll or resize. Steps with `set: true`
// open Settings and scroll the row into view. `modes` lists the device modes a step is for (data-device on
// <body>, set by ui.js; none = every mode). Step targets are checked against index.html by the self-test.
// Never uses confirm/prompt/alert.
import { $, device, DEVICE_NAMES } from './core.js';

const row = id => `#${id}`;   // a control id; the spotlight takes its whole .set-row
const TAB = ['tablet'], PHONE = ['phone'], PC = ['computer'], BIG = ['tablet', 'computer'];
export const STEPS = [
  { title: 'Welcome to Scribble', html: 'A one-minute tour of how Scribble is set up for this device, and how to change the screen to suit you. Everything is saved on this device and can be changed back any time in Settings.<br><small>Replay it any time from Settings → Help &amp; about.</small>', first: true },
  { sel: [row('device')], set: true, title: 'Tablet, phone or computer', html: d => `Scribble set itself up as a <b>${DEVICE_NAMES[d]}</b>. <b>Tablet</b> has every tool: the pen writes, your finger scrolls. <b>Phone</b>: your finger highlights. <b>Computer</b>: no pen; type your notes. If it guessed wrong, change it here.` },
  // ---- per device
  { sel: ['#tools [data-tool="hl"]'], modes: PHONE, title: 'Highlight with your finger', html: 'Drag along a line of text to highlight it. Highlights snap to the line and to whole words, so a fingertip can’t cut a word in half. To scroll, drag the strip at the side of the page, or use two fingers anywhere.' },
  { sel: ['#moreBtn'], modes: PHONE, title: 'More', html: '<b>⋯ More</b> holds Study, Reading, My Stuff, the margin, full screen, quick layout changes and Settings, so the bar has room for your tools.' },
  { sel: ['#moreBtn'], modes: BIG, title: 'More', html: '<b>⋯ More</b> holds Reading, My Stuff, the margin, full screen, Layout and Settings. <b>Layout</b> changes the screen in a tap: pen tools in the bar or docked at the side, hide the bar while reading, fit the text to the width, and density.' },
  { sel: ['#tools [data-tool="pen"]'], modes: TAB, title: 'Pen and finger', html: 'The pen writes and your finger scrolls (two fingers pinch to zoom). Palm on the screen? Taps from a resting hand are ignored.' },
  { sel: ['#tools [data-tool="text"]'], modes: PC, title: 'Typed notes', html: 'Pick <b>T</b>, then click in the margin and type. Drag over the Bible text with the highlighter to highlight. Notes and ink from your other devices show here too.' },
  { sel: ['#studyBtn'], modes: PC, title: 'Study panel', html: 'On a computer the Study panel opens beside the page. Close it with ✕ and it stays closed until you open it again here.' },
  // ---- Settings → Layout
  { sel: [row('lyBarRow'), row('lyAutoHide')], set: true, modes: BIG, title: 'Top bar', html: '<b>One row</b> keeps the bar to a single line by hiding the button labels (it wraps if it still doesn’t fit). <b>Hide the top bar while reading</b> slides it away as you scroll down; scroll up or touch the top edge to bring it back.' },
  { sel: [row('lyPalette')], set: true, modes: BIG, title: 'Pen tools', html: 'Keep the tools in the top bar, or dock them in a strip beside the page. <b>Away from my writing hand</b> puts the strip where your hand won’t cover it. ⋯ on the strip folds it away.' },
  { sel: [row('lyFitText')], set: true, title: 'Fit text to width', html: 'When you hide the margin (the <b>Margin</b> button), the Bible text grows to fill the screen. Your ink stays on its words, and the margin notes come back when you show it again.' },
  { sel: [row('lyStCompact'), row('lyResetSize')], set: true, modes: BIG, title: 'Study panel size', html: '<b>Compact Study header</b> puts the tabs in one sideways-scrolling row. Drag the panel’s edge to make it wider (or taller at the bottom); double-tap the edge or tap <b>Default size</b> to reset it.' },
  { sel: [row('lyDensity')], set: true, title: 'Density', html: '<b>Compact</b> fits more rows in Parallel, My Stuff, Search and Reading. <b>Comfortable</b> gives bigger, easier targets for a finger.' },
  // ---- the rest
  { sel: [row('marginSide'), row('paper'), row('ruling')], set: true, title: 'Paper and margin', html: 'Pick the page color, which side the notes margin sits on, and its paper: lines, grid, dots or blank. Your ink never moves.' },
  { sel: [row('hlSnap'), row('hlWords'), row('hlStrength'), row('hlEven'), row('hlStyle')], set: true, title: 'Highlighter', html: '<b>Snaps to the line</b> keeps a straight highlight on the middle of the line. On a phone it also snaps to <b>whole words</b>. <b>Underline marker</b> draws a thin band under the words instead. Strength and evened colors change how every highlight looks.' },
  { sel: [row('hand'), row('thumbSide'), row('thumbMode')], set: true, modes: TAB, title: 'Left or right hand', html: 'Handedness puts the round thumb eraser under your other hand and the docked tools away from your writing hand. The thumb eraser can switch on with a tap, or erase only while you hold it.' },
  { sel: [row('hand')], set: true, modes: PHONE, title: 'Left or right hand', html: 'Handedness puts the scroll strip on your writing side (Settings → Device &amp; touch → Scroll strip picks it yourself).' },
  { sel: ['#keyBox'], card: true, set: true, title: 'What your colors mean', html: 'Give each color pair a meaning (for example blue = questions), or start from a ready-made scheme. Picking a named color then shows its meaning for a moment.' },
  { sel: ['#barPickBtn'], set: true, title: 'Top bar buttons', html: '<b>Pick buttons…</b> hides the buttons you never use, to keep the bar short.' },
  { sel: ['#tourBtn'], set: true, title: 'That’s it', html: 'Replay this tour any time with <b>Replay tour</b>, here in Settings → Help &amp; about. <b>How to use Scribble</b> explains every tool.', last: true },
];

// ---- first run: decided at load, before the first chapter saves a reading position
const params = new URLSearchParams(location.search);
const embedded = (() => { try { return !!window.frameElement; } catch (e) { return true; } })();
if (document.getElementById('tourBtn') && !localStorage.getItem('ib.tour') && !localStorage.getItem('ib.pos') && !params.has('selftest') && !embedded) localStorage.setItem('ib.tour', 'pending');

const cl = document.body.classList;
const forMode = s => !s.modes || s.modes.includes(device());
const visible = el => !!el && el.getClientRects().length > 0;
let ui = null, i = 0, raf = 0, steps = [], menuAtStart = false, lastKey = '';

// The element to spotlight for one selector: a control's whole settings row, or (card: true) its card.
function targetOf(sel, card) {
  const el = document.querySelector(sel);
  if (!el) return null;
  return (card ? el.closest('.set-card') : el.closest('.set-row')) || el;
}
const targets = s => (s.sel || []).map(x => targetOf(x, s.card)).filter(Boolean);

function build() {
  ui = document.createElement('div');
  ui.id = 'tour';
  ui.innerHTML = '<div class="tourBlk"></div><div class="tourBlk"></div><div class="tourBlk"></div><div class="tourBlk"></div><div class="tourHole"></div>'
    + '<div class="tourCard" role="dialog" aria-modal="true" aria-labelledby="tourTitle"><div class="tcTop"><span class="tcStep"></span><button class="tcX" title="Close the tour" aria-label="Close the tour">✕</button></div>'
    + '<h3 id="tourTitle"></h3><div class="tcBody"></div>'
    + '<div class="tcBtns"><button class="tcSkip"></button><span class="tcGap"></span><button class="tcBack">‹ Back</button><button class="tcNext primary"></button></div><div class="tcBar"><i></i></div></div>';
  document.body.append(ui);
  ui.querySelector('.tcX').onclick = () => close();
  ui.querySelector('.tcSkip').onclick = () => close();
  ui.querySelector('.tcBack').onclick = () => go(i - 1, -1);
  ui.querySelector('.tcNext').onclick = () => (steps[i].last ? close() : go(i + 1, 1));
}

function setMenu(open) {
  const m = $('#menu');
  if (open === !m.hidden) return;
  if (open) {
    const f = $('#setFind');
    if (f.value) { f.value = ''; f.dispatchEvent(new Event('input')); }   // a search would hide rows
  }
  m.hidden = !open;
}

// Show step n, skipping (in direction dir) any step that doesn't apply here.
function go(n, dir = 1) {
  while (n >= 0 && n < steps.length) {
    const s = steps[n];
    if (!forMode(s)) { n += dir; continue; }
    if (s.sel) {
      setMenu(!!s.set);
      if (!targets(s).some(visible)) { n += dir; continue; }
    }
    break;
  }
  if (n < 0 || n >= steps.length) return n < 0 ? null : close();
  i = n;
  const s = steps[i];
  if (!s.sel) setMenu(menuAtStart);
  const card = ui.querySelector('.tourCard');
  const shown = steps.filter(forMode), pos = shown.indexOf(s) + 1;
  card.querySelector('.tcStep').textContent = s.first ? '' : `${pos - 1} of ${shown.length - 1}`;
  card.querySelector('#tourTitle').textContent = s.title;
  card.querySelector('.tcBody').innerHTML = typeof s.html === 'function' ? s.html(device()) : s.html;
  card.querySelector('.tcSkip').textContent = s.first ? 'Not now' : s.last ? '' : 'Skip tour';
  card.querySelector('.tcSkip').hidden = !!s.last;
  card.querySelector('.tcBack').hidden = !!s.first;
  card.querySelector('.tcNext').textContent = s.first ? 'Show me ›' : s.last ? 'Done' : 'Next ›';
  card.querySelector('.tcBar i').style.width = (pos / shown.length * 100) + '%';
  // Bring the target into view: tall ones by their top, others in the middle (room for the card above or below).
  const el = targets(s).find(visible);
  if (el) {
    const r = el.getBoundingClientRect();
    if (s.set) el.scrollIntoView({ block: r.height > innerHeight * 0.45 ? 'start' : 'center' });
  }
  lastKey = '';
  update();
  card.querySelector('.tcNext').focus({ preventScroll: true });
}

// Keep the hole, the blockers and the card on the target (every frame while the tour is open).
function place() {
  raf = requestAnimationFrame(place);
  update();
}
function update() {
  cl.remove('barhid');                                  // an auto-hiding bar (Read layout) stays put during the tour
  const s = steps[i], card = ui.querySelector('.tourCard'), hole = ui.querySelector('.tourHole'), blk = ui.querySelectorAll('.tourBlk');
  const vw = innerWidth, vh = innerHeight, P = 6, M = 12;
  let r = null;
  for (const el of targets(s).filter(visible)) {
    const b = el.getBoundingClientRect();
    r = r ? { l: Math.min(r.l, b.left), t: Math.min(r.t, b.top), r: Math.max(r.r, b.right), b: Math.max(r.b, b.bottom) } : { l: b.left, t: b.top, r: b.right, b: b.bottom };
  }
  if (r) r = { l: Math.max(2, r.l - P), t: Math.max(2, r.t - P), r: Math.min(vw - 2, r.r + P), b: Math.min(vh - 2, r.b + P) };
  const cw = card.offsetWidth, ch = card.offsetHeight;
  const key = [vw, vh, cw, ch, r && [r.l, r.t, r.r, r.b].map(Math.round)].join();
  if (key === lastKey) return;
  lastKey = key;
  if (!r || r.b <= r.t) {                               // nothing to point at: dim everything, card in the middle
    hole.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0`;
    blk[0].style.cssText = `left:0;top:0;width:${vw}px;height:${vh}px`;
    for (const x of [blk[1], blk[2], blk[3]]) x.style.cssText = 'width:0;height:0';
    card.style.left = Math.max(M, (vw - cw) / 2) + 'px'; card.style.top = Math.max(M, (vh - ch) / 2) + 'px';
    return;
  }
  hole.style.cssText = `left:${r.l}px;top:${r.t}px;width:${r.r - r.l}px;height:${r.b - r.t}px`;
  blk[0].style.cssText = `left:0;top:0;width:${vw}px;height:${r.t}px`;
  blk[1].style.cssText = `left:0;top:${r.b}px;width:${vw}px;height:${vh - r.b}px`;
  blk[2].style.cssText = `left:0;top:${r.t}px;width:${r.l}px;height:${r.b - r.t}px`;
  blk[3].style.cssText = `left:${r.r}px;top:${r.t}px;width:${vw - r.r}px;height:${r.b - r.t}px`;
  let top;
  if (vh - r.b - M >= ch + M) top = r.b + M;            // below the target
  else if (r.t - M >= ch + M) top = r.t - M - ch;       // above it
  else top = vh - ch - M;                               // no room: at the bottom of the screen
  card.style.top = Math.max(M, top) + 'px';
  card.style.left = Math.min(vw - cw - M, Math.max(M, (r.l + r.r) / 2 - cw / 2)) + 'px';
}

function onKey(e) {
  if (!ui || !$('#dialog').hidden) return;
  const tag = (e.target && e.target.tagName) || '';
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  else if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
  else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); steps[i].last ? close() : go(i + 1, 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); if (!steps[i].first) go(i - 1, -1); }
}

export function startTour() {
  if (ui) return;
  steps = STEPS;
  menuAtStart = !$('#menu').hidden;
  document.querySelectorAll('.popmenu').forEach(m => m.hidden = true);
  build();
  addEventListener('keydown', onKey, true);
  go(0);
  place();
}

function close() {
  if (!ui) return;
  cancelAnimationFrame(raf);
  removeEventListener('keydown', onKey, true);
  ui.remove(); ui = null;
  localStorage.setItem('ib.tour', 'done');
  setMenu(menuAtStart);
  if (menuAtStart) $('#tourBtn').scrollIntoView({ block: 'center' });
}

if ($('#tourBtn')) {
  $('#tourBtn').onclick = () => startTour();
  // First run: once the first chapter is on screen and nothing else is open.
  if (localStorage.getItem('ib.tour') === 'pending') {
    const t0 = Date.now();
    const tryStart = () => {
      const busy = document.querySelector('.modal:not([hidden]), .drawer.full:not([hidden])') || !document.querySelector('.page');
      if (!busy) startTour();
      else if (Date.now() - t0 < 60000) setTimeout(tryStart, 1500);
    };
    setTimeout(tryStart, 1500);
  }
}
