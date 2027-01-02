// Starting layouts (Settings → Device & layout): Simple or Study for a tablet or computer, one for a phone. Each card
// has a small drawing of the screen. A starting point, not a mode: picking one writes ordinary settings once (the
// buttons, where the pen tools sit, Study open or closed, the margin), after showing what will change, and Undo puts
// everything back. Nothing remembers which one you picked; "In use" is worked out from the settings (presetOn).
// Colors, notes and Bibles are never touched. The table itself is PRESETS in core.js.
// Your own saved layouts (mylayouts.js) sit in the same row: save the screen as it is, use it later or on another
// device, update, rename or delete it.
import { $, esc, st, prefs, ask, toast, on, emit, pickDevice, device, DEVICE_NAMES, PRESETS, presetKeys, presetOn } from './core.js';
import { BUTTONS, placeOf } from './custom.js';
import { layouts, loadLayouts, saveLayouts, snapshot, keysOf, diff, inUse, freeName } from './mylayouts.js';

const box = $('#presetBox'), get = k => localStorage.getItem(k);
const detected = () => pickDevice({ short: Math.min(screen.width, screen.height), fine: matchMedia('(pointer: fine)').matches, hover: matchMedia('(hover: hover)').matches });
const studyOpen = () => !$('#study').hidden;
let picked = null, undo = null, others = false;
const now = () => ({ device: device(), side: st.side, noMargin: st.noMargin, study: studyOpen() });
const listAt = (g, k) => { try { return JSON.parse(g(k)) || []; } catch (e) { return []; } };
// A saved layout in the shape of a starting one, for its card and drawing.
const own = l => { const g = k => l.set[k] ?? null, pal = g('ib.palette');
  return { id: l.id, device: l.device, name: l.name, about: 'Saved by you', hide: listAt(g, 'ib.barHide').filter(k => k !== 'labels'), add: listAt(g, 'ib.barAdd'),
    docked: !!pal && pal !== 'bar' && l.device !== 'phone', study: l.study, noMargin: l.noMargin, side: l.side, pal, mine: l }; };
const all = () => [...PRESETS, ...layouts.map(own)];

// ---- the drawings: W x H boxes in a 168 x 112 frame, colored by class (style.css .psk), so they follow dark mode
function sketch(p) {
  const r = (x, y, w, h, c, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${c}"/>`;
  const dots = (n, x, y, dx, dy, c = 'pi') => Array.from({ length: n }, (_, i) => `<circle cx="${x + i * dx}" cy="${y + i * dy}" r="2" class="${c}"/>`).join('');
  const lines = (x, y, w, n, gap, c = 'pt') => Array.from({ length: n }, (_, i) => r(x, y + i * gap, i % 4 === 3 ? w * 0.6 : w, 2, c, 1)).join('');
  const phone = p.device === 'phone', pc = p.device === 'computer', full = !p.hide.length;
  const [X, Y, W, H] = phone ? [56, 4, 56, 104] : pc ? [14, 4, 140, 88] : [8, 6, 152, 100];
  const bar = 11, top = Y + bar, h = H - bar, strip = p.docked ? 11 : 0;
  const pal = p.mine ? p.pal : get('ib.palette'), stripRight = strip && (pal === 'right' || (pal !== 'left' && get('ib.hand') === 'left'));
  const study = p.study ? 46 : 0, x0 = X + (stripRight ? 0 : strip), w = W - strip - study;
  const mw = p.noMargin ? 0 : w * 0.36, mRight = (p.side || st.side) === 'right', tx = x0 + (mRight ? 0 : mw), id = 'psk-' + p.id;
  let s = `<defs><clipPath id="${id}">${r(X, Y, W, H, '', 5)}</clipPath></defs>`;
  if (pc) s += r(74, 92, 20, 8, 'pf') + r(56, 99, 56, 4, 'pf', 2);
  s += `<g clip-path="url(#${id})">` + r(X, Y, W, H, 'pp') + r(X, Y, W, bar, 'pb');
  s += r(X + 5, Y + 4, 14, 3, 'pi', 1.5);                                                                   // the passage button
  const tools = phone ? 0 : p.docked ? 0 : full ? 9 : 5;
  s += dots(tools, X + W - (tools * 7) - 16, Y + 5.5, 7, 0) + (phone ? '' : dots(1, X + W - 12, Y + 5.5, 0, 0, p.study ? 'pa' : 'pi')) + dots(1, X + W - 5, Y + 5.5, 0, 0);
  if (strip) s += r(stripRight ? X + w : X, top, strip, h, 'pb') + dots(9, (stripRight ? X + w : X) + 5.5, top + 7, 0, 9);
  if (mw) s += r(mRight ? x0 + w - mw : x0, top, mw, h, 'pm') + Array.from({ length: Math.floor(h / 8) }, (_, i) => r(mRight ? x0 + w - mw : x0, top + 8 + i * 8, mw, .7, 'pl')).join('')
    + `<path d="M${(mRight ? x0 + w - mw : x0) + 5} ${top + 22}q4 -9 7 0t7 0" class="pw"/>`;                  // a bit of handwriting
  s += lines(tx + 5, top + 8, w - mw - 10, Math.floor((h - 10) / 7), 7);
  if (!phone) s += r(tx + 5, top + 21, (w - mw - 10) * 0.7, 4, 'ph', 1);                                       // a highlight
  if (study) s += r(X + W - study, top, study, h, 'ps') + r(X + W - study, top, .8, h, 'pl') + r(X + W - study + 5, top + 5, 20, 3, 'pa', 1.5) + lines(X + W - study + 5, top + 14, study - 10, Math.floor((h - 16) / 7), 7);
  return `<svg viewBox="0 0 168 112" class="psk" aria-hidden="true">${s}</g>${r(X, Y, W, H, 'pe', 5)}</svg>`;
}

// ---- what picking one would change, in words
function changes(p) {
  const out = [], phone = p.device === 'phone', same = p.device === device(), keys = p.mine ? keysOf(p.mine) : presetKeys(p, get);
  if (!same) out.push(`Device: ${DEVICE_NAMES[device()]} → ${DEVICE_NAMES[p.device]}`);
  const go = { bar: [], more: [] };
  for (const b of BUTTONS) {
    const start = phone ? b[4] : b[3]; if (!start || (b[0] === 'pen' && p.device !== 'tablet')) continue;
    const to = p.hide.includes(b[0]) ? 'more' : p.add && p.add.includes(b[0]) ? 'bar' : start;
    if (to !== placeOf(b, phone)) go[to].push(b[1]);
  }
  if (go.more.length) out.push(`Into ⋯ More: ${go.more.join(' · ')}`);
  if (go.bar.length) out.push(`Out of ⋯ More: ${go.bar.join(' · ')}`);
  const docked = v => !!v && v !== 'bar';
  if (p.mine) {
    const d = diff(p.mine, get).filter(([k]) => !(phone && ['ib.palette', 'ib.ftMin', 'ib.barRow', 'ib.autoHide'].includes(k)) && !(k === 'ib.ftMin' && !p.docked));
    for (const [, name, to] of d) if (to) out.push(`${name}: ${to}`);
    if (listAt(get, 'ib.barHide').includes('labels') !== listAt(k => keys[k], 'ib.barHide').includes('labels')) out.push('Button labels: ' + (listAt(k => keys[k], 'ib.barHide').includes('labels') ? 'hidden' : 'shown'));
    if (d.some(x => x[1] === 'size')) out.push('Panel sizes');
    if (p.side !== st.side) out.push(`Notes margin on the ${p.side}`);
  } else if (!phone && docked(get('ib.palette')) !== docked(keys['ib.palette'])) out.push(p.docked ? 'Pen tools: docked beside the page' : 'Pen tools: in the top bar');
  if (studyOpen() !== p.study) out.push(p.study ? 'Study opens, and is open when Scribble starts' : 'Study closes');
  if (!p.mine && phone && get('ib.viewOnly') !== '1') out.push('View only: one finger scrolls, nothing gets marked');
  if (st.noMargin !== p.noMargin) out.push(p.noMargin ? 'The notes margin is hidden' : 'The notes margin shows');
  return out;
}

// ---- apply and undo
const write = o => { for (const k in o) o[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, o[k]); };
const turn = (id, v) => { const el = $(id); if (el.value !== v) { el.value = v; el.dispatchEvent(new Event('change', { bubbles: false })); } };
function put(keys, noMargin, study, side = st.side) {
  write(keys);
  if ('ib.stDock' in keys) {                                 // a saved layout: these have a control that applies them
    turn('#stDockSel', keys['ib.stDock'] || 'auto'); turn('#railSide', keys['ib.rail'] || 'right');
    emit('thumbplace'); $('#floatTools').classList.toggle('min', keys['ib.ftMin'] === '1');
  }
  turn('#marginSide', side);
  st.noMargin = noMargin; prefs();
  emit('setup');                                             // ui.js: device and margin; custom.js: buttons
  dispatchEvent(new Event('resize'));                        // layout.js: the rest, and its Settings controls
  if (studyOpen() !== study) $('#studyBtn').click();
  write(keys);                                               // opening or closing Study writes its own key
}
function use(p) {
  const keys = p.mine ? keysOf(p.mine) : presetKeys(p, get), cur = get('ib.device') || 'auto';
  if (p.device !== device()) keys['ib.device'] = detected() === p.device ? 'auto' : p.device; else keys['ib.device'] = cur === 'auto' ? get('ib.device') : cur;
  undo = { name: title(p), keys: Object.fromEntries(Object.keys(keys).map(k => [k, get(k)])), noMargin: st.noMargin, study: studyOpen(), side: st.side };
  put(keys, p.noMargin, p.study, p.side);
  picked = null; others = false; render();
}
const title = p => p.device === 'phone' && !p.mine ? 'Phone' : `${DEVICE_NAMES[p.device]}: ${p.name}`;

// ---- your own: save, update, rename, delete
async function saveNew() {
  const name = await ask('Name this layout (e.g. Sermon notes):', { input: freeName('My layout', layouts) });
  if (!name || !name.trim()) return;
  const l = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: freeName(name.trim().slice(0, 40), layouts), at: Date.now(), ...snapshot(get, now()) };
  picked = undo = null; await saveLayouts([...layouts, l]); toast(`Saved “${l.name}”`);
}
async function change(what) {
  const l = layouts.find(x => x.id === picked); if (!l) return;
  const swap = n => saveLayouts(layouts.map(x => x.id === l.id ? { ...n, at: Date.now() } : x));
  if (what === 'update') { if (await ask(`Replace “${l.name}” with your screen as it is now?`)) { await swap({ ...l, ...snapshot(get, now()) }); toast(`Updated “${l.name}”`); } }
  else if (what === 'rename') { const n = await ask('New name:', { input: l.name }); if (n && n.trim()) await swap({ ...l, name: freeName(n.trim().slice(0, 40), layouts, l) }); }
  else if (await ask(`Delete the layout “${l.name}”? Your screen stays as it is.`)) { picked = null; await saveLayouts(layouts.filter(x => x.id !== l.id)); }
}

// ---- the cards
function render() {
  const every = all(), mine = every.filter(p => p.device === device()), rest = every.filter(p => p.device !== device());
  const card = p => { const on = p.mine ? inUse(p.mine, get, now()) : p.device === device() && presetOn(p, get, st.noMargin);
    return `<button class="pcard${picked === p.id ? ' on' : ''}" data-preset="${p.id}" aria-pressed="${picked === p.id}">${sketch(p)}<b>${esc(others && p.device !== device() ? title(p) : p.name)}${on ? ' <span class="pnow">In use</span>' : ''}</b><small>${esc(p.about)}</small></button>`; };
  const p = every.find(x => x.id === picked), ch = p && changes(p);
  const edit = p && p.mine ? `<div class="pown">${ch.length && p.device === device() ? '<button data-update>Update to my screen now</button>' : ''}<button data-rename>Rename</button><button data-del>Delete</button></div>` : '';
  const ask = p ? `<div class="pask">${ch.length ? `<b>${esc(title(p))} will change:</b><ul>${ch.map(c => `<li>${esc(c)}</li>`).join('')}</ul><div class="set-btns"><button data-use class="pgo">Use this layout</button><button data-no>Cancel</button></div>` : '<p class="fine">Your screen is already set up like this.</p>'}${edit}</div>` : '';
  const plus = '<button class="pcard psave" data-save><i aria-hidden="true">+</i><b>Save my layout</b><small>Keep the screen as it is now under a name of your own.</small></button>';
  const row = (list, more = '') => `<div class="pcards">${list.map(card).join('')}${more}</div>`;
  box.innerHTML = '<p class="fine">Pick one to start from, then change anything you like below. Your notes, colors and Bibles stay as they are. Layouts you save sync with your account.</p>'
    + (undo ? `<div class="pask pdone"><span>Now set up as <b>${esc(undo.name)}</b>.</span><button data-undo>Undo</button></div>` : '')
    + row(mine, plus) + (mine.includes(p) ? ask : '')
    + `<button class="mini" data-others aria-expanded="${others}">${others ? 'Hide other devices' : 'Different device…'}</button>`
    + (others ? row(rest) + (rest.includes(p) ? ask : '') : '');
}
box.addEventListener('click', e => {
  const t = s => e.target.closest(s), c = t('[data-preset]');
  if (c) { picked = picked === c.dataset.preset ? null : c.dataset.preset; undo = null; render(); const a = box.querySelector('.pask'); if (a) a.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  else if (t('[data-use]')) use(all().find(p => p.id === picked));
  else if (t('[data-save]')) saveNew();
  else if (t('[data-update]') || t('[data-rename]') || t('[data-del]')) change(t('[data-update]') ? 'update' : t('[data-rename]') ? 'rename' : 'delete');
  else if (t('[data-no]')) { picked = null; render(); }
  else if (t('[data-others]')) { others = !others; if (!others) picked = null; render(); }
  else if (t('[data-undo]')) { const u = undo; undo = null; put(u.keys, u.noMargin, u.study, u.side); render(); }
});
// Drawn when Settings opens (the "In use" mark follows what you changed since) and when the device changes.
new MutationObserver(() => { if (!$('#menu').hidden) { picked = undo = null; others = false; render(); } }).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });
$('#setMain').addEventListener('change', () => { if (!$('#menu').hidden) setTimeout(render, 0); });
for (const ev of ['buttons', 'device', 'layouts']) on(ev, () => { if (!$('#menu').hidden) render(); });
render();
loadLayouts();
