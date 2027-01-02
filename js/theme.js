// Theme (light / dark / follow the device) and red letter on or off, from Settings (⚙).
// Dark mode swaps the CSS color variables (style.css) and shows ink in dark-page colors (core.js inkColor);
// your ink is stored unchanged. Layout never changes, so ink stays where you wrote it.
//
// Samsung Internet has a dark mode of its own that recolors every page, so the same settings look different there. The
// color-scheme declarations (here, index.html, style.css) ask browsers not to; where it does so anyway only its own
// setting helps, and a page can't tell. So in that browser Settings → Appearance explains it, and a note shows once.
import { $, st, emit, ask } from './core.js';

const media = matchMedia('(prefers-color-scheme: dark)');
const pick = () => localStorage.getItem('ib.theme') || 'auto';

export function applyTheme(redraw) {
  const dark = pick() === 'dark' || (pick() === 'auto' && media.matches);
  const changed = dark !== st.dark;
  st.dark = dark;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=color-scheme]').content = dark ? 'only dark' : 'only light';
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

if (/SamsungBrowser/.test(navigator.userAgent)) {
  const how = 'When your device is in dark mode, Samsung Internet can recolor pages its own way, so Scribble may not match your other devices. To stop that, open the browser’s Settings → Labs and turn on “Use website dark theme”. Some versions have it under Settings → Webpage view → Dark mode instead: turn off “Force Dark mode for web content”.';
  const p = document.createElement('p'); p.className = 'fine'; p.id = 'samsungTip'; p.textContent = 'Colors look different here? ' + how;
  $('#theme').closest('.set-card').after(p);
  // Once, and never on top of the first tour.
  if (!localStorage.getItem('ib.samsungTip') && localStorage.getItem('ib.tour') !== 'pending') setTimeout(() => { localStorage.setItem('ib.samsungTip', '1'); ask(how, { alert: true }); }, 4000);
}
