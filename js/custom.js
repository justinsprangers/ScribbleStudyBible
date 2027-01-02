// Look-and-feel choices from Settings, all per device (localStorage), none of which move ink:
// paper color, margin ruling, highlighter strength, red-letter color, handedness, and the button picker (Pick buttons…: top bar or ⋯ More).
// Colors live in style.css under :root[data-paper|data-hl|data-wj] (light and dark versions).
import { $, esc, on, emit, toast, SIMPLE, hlEven, clearInkColors } from './core.js';

const root = document.documentElement;
const pref = (k, d) => localStorage.getItem('ib.' + k) || d;
function bindSelect(id, key, def, apply) {
  const el = $('#' + id);
  el.value = pref(key, def);
  el.addEventListener('change', () => { localStorage.setItem('ib.' + key, el.value); apply(el.value); });
  apply(el.value);
}

// Paper, highlighter strength, red-letter color: a data attribute on <html>; style.css has the colors.
bindSelect('paper', 'paper', 'warm', v => { root.dataset.paper = v; });
bindSelect('hlStrength', 'hlStrength', 'normal', v => { root.dataset.hl = v; });
$('#hlEven').checked = hlEven();
$('#hlEven').onchange = () => { localStorage.setItem('ib.hlEven', $('#hlEven').checked ? '1' : '0'); clearInkColors(); emit('theme'); };
bindSelect('wjColor', 'wj', 'red', v => { root.dataset.wj = v; });
bindSelect('hlStyle', 'hlStyle', 'full', () => {});   // read by ink.js when a highlight starts

// Margin ruling: the shared SVG pattern every page's margin (and print) fills with. 33.6 = text line height.
const RULE = {
  lines: [400, '<line x1="0" x2="400" y1="33.1" y2="33.1" class="mline"/>'],
  grid: [33.6, '<line x1="0" x2="33.6" y1="33.1" y2="33.1" class="mline"/><line x1="33.1" x2="33.1" y1="0" y2="33.6" class="mline"/>'],
  dots: [33.6, '<circle cx="16.8" cy="33.1" r="1.5" class="mdot"/>'],
  blank: [400, ''],
};
bindSelect('ruling', 'ruling', 'lines', v => {
  const [w, svg] = RULE[v] || RULE.lines, pat = $('#mlinePat');
  pat.setAttribute('width', w); pat.innerHTML = svg;
  root.dataset.ruling = v;
});

// Handedness: a preset for the two side choices (each can still be changed on its own).
{
  const hand = $('#hand');
  hand.value = pref('hand', 'right');
  hand.onchange = () => {
    localStorage.setItem('ib.hand', hand.value);
    const left = hand.value === 'left';
    for (const [id, v] of [['thumbSide', left ? 'right' : 'left'], ['railSide', left ? 'left' : 'right']]) {
      const s = $('#' + id); if (s.value === 'off') continue;
      s.value = v; s.dispatchEvent(new Event('change'));
    }
  };
}

// Top bar "Pick buttons…": each button sits in the top bar (or the docked tool strip) or in ⋯ More. One table for
// both: the picker and the style rules below, and the ⋯ More menu (ui.js), which clicks the real buttons. The passage
// button and ⋯ More itself always stay in the bar.
//   [key, label, selectors, where it starts, where it starts on a phone ('' = no such button there), menu ids]
// Saved (per device) only where you differ from the start: ib.barHide = moved to ⋯ More, ib.barAdd = moved to the bar.
const TOOL = k => `#tools [data-tool="${k}"]`;
export const BUTTONS = [
  ['back', 'Back / Forward', '#hopBtns', 'bar', 'bar', ['#backBtn', '#fwdBtn']], ['nb', 'Notebook / translation', '#nbBtn', 'bar', 'bar'],
  ['search', 'Search', '#searchForm, #searchBtn', 'bar', 'bar', ['#searchBtn']], ['view', 'View only', '#viewBtn', '', 'bar'],
  ['pen', 'Pen', TOOL('pen'), 'bar', ''], ['hl', 'Highlighter', TOOL('hl'), 'bar', 'bar'], ['erase', 'Eraser', TOOL('erase'), 'bar', 'bar'],
  ['lasso', 'Lasso', TOOL('lasso'), 'bar', 'bar'], ['text', 'Text box', TOOL('text'), 'bar', 'bar'], ['note', 'Sticky note', TOOL('note'), 'bar', 'bar'],
  ['colors', 'Colors', '#swatches', 'bar', 'bar', []], ['widths', 'Widths, straight line, text size', '#widths, #toolExtra', 'bar', 'bar', []],
  ['undo', 'Undo / Redo', '#undo, #redo', 'bar', 'bar', ['#undo', '#redo']],
  ['tabs', 'New tab', '#tabBtn', 'bar', 'more'], ['study', 'Study', '#studyBtn', 'bar', 'more'],
  ['read', 'Reading', '#readBtn', 'more', 'more'], ['stuff', 'My stuff', '#stuffBtn', 'more', 'more'], ['margin', 'Margin', '#marginBtn', 'more', 'more'],
  ['fs', 'Full screen', '#fs', 'more', 'more'], ['zoom', 'Zoom', '#zoom', 'more', '', ['#zoomPct']], ['img', 'Add a picture', '#imgBtn', 'more', 'more'],
  ['layout', 'Layout', '#layoutBtn', 'more', 'more'], ['settings', 'Settings', '#menuBtn', 'more', 'more'],
];
// The picture on a button: its icon, or the text that stands in for one. Used by the picker and by ⋯ More (ui.js).
export const iconOf = b => b.id === 'zoomPct' ? '⤢' : b.querySelector('svg') ? b.querySelector('svg').outerHTML : esc((b.querySelector('i') || b.firstChild).textContent.trim());
// For the picker: both arrows of a pair, your real colors, the three widths.
const pickIcon = b => b[0] === 'colors' ? [...document.querySelectorAll('#swatches .sw')].slice(0, 4).map(s => `<i class="pdot" style="background:${getComputedStyle(s).backgroundColor}"></i>`).join('')
  : b[0] === 'widths' ? [3, 6, 9].map(n => `<i class="pdot" style="width:${n}px;height:${n}px;background:currentColor"></i>`).join('')
  : (b[5] || [b[2]]).map(s => iconOf($(s))).join('');
const list = k => { try { return JSON.parse(localStorage.getItem('ib.' + k)) || []; } catch (e) { return []; } };
const starts = (b, phone) => phone ? b[4] : b[3];
export let showAllTools;
// 'bar', 'more', or '' when the device has no such button.
export const placeOf = (b, phone) => { const d = starts(b, phone); return d && (list('barHide').includes(b[0]) ? 'more' : list('barAdd').includes(b[0]) ? 'bar' : d); };
{
  // A new device's shorter bar (core.js simpleStart): the one tap that brings the rest back.
  showAllTools = () => { save('barHide', list('barHide').filter(k => !SIMPLE.includes(k))); localStorage.removeItem('ib.simple'); if (!box.hidden) render(); changed(); toast('All the tools are in the top bar now'); };
  const box = $('#barPick'), style = document.createElement('style'), btn = $('#barPickBtn');
  const phone = () => document.body.classList.contains('simple');
  document.head.append(style);
  const save = (k, v) => v.length ? localStorage.setItem('ib.' + k, JSON.stringify(v)) : localStorage.removeItem('ib.' + k);
  const apply = () => {
    let css = list('barHide').includes('labels') ? '#bar .nb span{display:none!important}' : '';
    for (const ph of [false, true]) for (const b of BUTTONS) {
      const p = placeOf(b, ph), body = ph ? 'body.simple' : 'body:not(.simple)';
      // Search opened from ⋯ More shows its box; a picture can't be added while only reading; the tab strip has its own +.
      if (p === 'more') css += b[2].split(', ').map(s => `${body}${s === '#searchForm' ? ':not(.searching)' : ''} ${s}{display:none!important}`).join('') + (b[0] === 'search' ? `${body}:not(.searching) #moreBtn{margin-left:auto}` : '');   // no search box to push it right
      else if (p === 'bar' && starts(b, ph) === 'more') css += `${body}${b[0] === 'img' ? ':not(.readonly):not(.viewonly)' : b[0] === 'tabs' ? ':not(.hastabs)' : ''} #bar ${b[2]}{display:inline-flex!important}`;
    }
    style.textContent = css;
    marks();
  };
  // ⋯ More lights up while the tool in use is one that sits inside it.
  const marks = () => { const b = BUTTONS.find(x => x[0] === document.body.dataset.tool); $('#moreBtn').classList.toggle('on', !!b && placeOf(b, phone()) === 'more'); };
  on('tool', marks);
  const render = () => {
    const ph = phone(), pen = document.body.classList.contains('tablet');
    box.innerHTML = BUTTONS.filter(b => placeOf(b, ph) && (b[0] !== 'pen' || pen)).map(b => `<div class="set-row" data-bk="${b[0]}"><span class="bkico${b[0] === 'nb' ? ' txt' : ''}" aria-hidden="true">${pickIcon(b)}</span><span><b>${esc(b[1])}</b></span><span class="seg small" role="group" aria-label="${esc(b[1])}">${
      [['bar', 'Top bar'], ['more', '⋯ More']].map(([v, n]) => `<button data-to="${v}" class="${placeOf(b, ph) === v ? 'on' : ''}" aria-pressed="${placeOf(b, ph) === v}">${n}</button>`).join('')}</span></div>`).join('')
      + `<label class="set-row"><span><b>Button labels</b><small>The small words under the icons</small></span><input type="checkbox" class="switch" id="barLabels"${list('barHide').includes('labels') ? '' : ' checked'}></label>`
      + '<div class="set-row"><span></span><button class="mini" id="barReset">Put everything back</button></div>';
  };
  on('setup', () => { apply(); if (!box.hidden) render(); });       // a starting layout was picked (presets.js)
  const changed = () => { apply(); dispatchEvent(new Event('resize')); emit('buttons'); };   // the bar re-measures itself (layout.js)
  const move = (k, v) => {
    const b = BUTTONS.find(x => x[0] === k), rest = n => list(n).filter(x => x !== k), same = starts(b, phone()) === v;
    save('barHide', same || v === 'bar' ? rest('barHide') : [...rest('barHide'), k]);
    save('barAdd', same || v === 'more' ? rest('barAdd') : [...rest('barAdd'), k]);
  };
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-to]');
    if (t) {
      const row = t.closest('[data-bk]'); move(row.dataset.bk, t.dataset.to);
      row.querySelectorAll('[data-to]').forEach(x => { x.classList.toggle('on', x === t); x.setAttribute('aria-pressed', x === t); });
      changed();
    } else if (e.target.id === 'barReset') { save('barHide', []); save('barAdd', []); render(); changed(); }
  });
  box.addEventListener('change', e => { if (e.target.id === 'barLabels') { const r = list('barHide').filter(x => x !== 'labels'); save('barHide', e.target.checked ? r : [...r, 'labels']); changed(); } });
  btn.onclick = () => { box.hidden = !box.hidden; if (!box.hidden) render(); btn.setAttribute('aria-expanded', !box.hidden); };
  on('device', () => { if (!box.hidden) render(); marks(); });
  apply();
}
