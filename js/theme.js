// Theme (light / dark / follow the device) and red letter on or off, from the menu (☰).
// Dark mode swaps the CSS color variables (style.css) and shows ink in dark-page colors (core.js inkColor);
// your ink is stored unchanged. Layout never changes, so ink stays where you wrote it.
import { $, st, emit } from './core.js';

const media = matchMedia('(prefers-color-scheme: dark)');
const pick = () => localStorage.getItem('ib.theme') || 'auto';

export function applyTheme(redraw) {
  const dark = pick() === 'dark' || (pick() === 'auto' && media.matches);
  const changed = dark !== st.dark;
  st.dark = dark;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#1f1d1a' : '#f6f3ec';
  document.body.classList.toggle('nored', !st.red);
  if (changed && redraw) emit('theme');
}
media.addEventListener('change', () => applyTheme(true));

$('#theme').value = pick();
$('#theme').onchange = e => { localStorage.setItem('ib.theme', e.target.value); applyTheme(true); };
$('#redLetter').checked = st.red;
$('#redLetter').onchange = e => { st.red = e.target.checked; localStorage.setItem('ib.red', st.red ? '1' : '0'); applyTheme(false); };
applyTheme(false);
