// Look-and-feel choices from Settings, all per device (localStorage), none of which move ink:
// paper color, margin ruling, highlighter strength, red-letter color, handedness, and the top-bar button picker (Pick buttons…, always applied).
// Colors live in style.css under :root[data-paper|data-hl|data-wj] (light and dark versions).
import { $, esc, emit, hlEven, clearInkColors } from './core.js';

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

// Top bar "Pick buttons…": hides the buttons you switch off (Settings always stays).
const BUTTONS = [
  ['back', 'Back / Forward (← →)', '#hopBtns'], ['nb', 'Notebook / translation', '#nbBtn'], ['turn', 'Previous / next chapter', '#prev, #next'], ['tabs', 'New tab', '#tabBtn'],
  ['search', 'Search box', '#searchForm'],
  ['pen', 'Pen', '#tools [data-tool="pen"]'], ['hl', 'Highlighter', '#tools [data-tool="hl"]'], ['erase', 'Eraser', '#tools [data-tool="erase"]'],
  ['lasso', 'Lasso', '#tools [data-tool="lasso"]'], ['text', 'Text box', '#tools [data-tool="text"]'], ['note', 'Sticky note', '#tools [data-tool="note"]'],
  ['img', 'Picture', '#tools .imgbtn'], ['colors', 'Colors', '#swatches'], ['widths', 'Widths and straight line', '#widths, #toolExtra'],
  ['undo', 'Undo / redo', '#undo, #redo'], ['zoom', 'Zoom', '#zoom'], ['margin', 'Hide margin', '#marginBtn'], ['fs', 'Full screen', '#fs'],
  ['read', 'Reading', '#readBtn'], ['stuff', 'My Stuff', '#stuffBtn'], ['study', 'Study', '#studyBtn'], ['layout', 'Layout adjustments', '#layoutBtn'], ['labels', 'Button labels', '#bar .nb span'],
];
{
  const box = $('#barPick'), style = document.createElement('style'), btn = $('#barPickBtn');
  document.head.append(style);
  const hidden = () => { try { return JSON.parse(localStorage.getItem('ib.barHide')) || []; } catch (e) { return []; } };
  const apply = () => {
    const hide = hidden();
    style.textContent = BUTTONS.filter(b => hide.includes(b[0])).map(b => b[2].split(', ').map(s => s + '{display:none!important}').join('')).join('');
  };
  box.innerHTML = BUTTONS.map(([k, label]) => `<label class="set-row"><span><b>${esc(label)}</b></span><input type="checkbox" class="switch" data-bk="${k}"></label>`).join('');
  box.querySelectorAll('[data-bk]').forEach(c => {
    c.checked = !hidden().includes(c.dataset.bk);
    c.onchange = () => {
      const h = new Set(hidden()); c.checked ? h.delete(c.dataset.bk) : h.add(c.dataset.bk);
      localStorage.setItem('ib.barHide', JSON.stringify([...h])); apply();
    };
  });
  btn.onclick = () => { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', !box.hidden); };
  apply();
}
