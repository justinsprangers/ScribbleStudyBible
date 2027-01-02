// Typed text boxes on a page (T tool). Times New Roman, small by default.
// A text box: {id, x, y, w, s (font px), c (color), t (text), a (verse anchor), z (column)}.
import { st, PAGE_W, ZONE, r1, offX, zoneAtScreen, zoneAt, zoneOf, inkColor } from './core.js';

const boxEls = new WeakMap();
export const plainText = t => ({ ...(t.id ? { id: t.id } : {}), x: t.x, y: t.y, w: t.w, s: t.s, c: t.c, t: t.t, a: t.a, z: t.z });

export function textTap(page, x, y) {
  const a = document.activeElement;
  if (a && a.closest && a.closest('.tb')) { a.blur(); return; }   // first tap just finishes editing
  const z = zoneAt(page, x, y), lim = st.contain ? ZONE[z] : [0, PAGE_W];
  const cx = Math.min(Math.max(x - offX(z), lim[0]), lim[1] - 80);
  const t = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), z, x: r1(cx), y: r1(y - st.tsize * 0.7), w: r1(Math.min(280, lim[1] - cx)), s: st.tsize, c: st.color.pen, t: '' };
  t.a = page.anchorAt(t.y + 10);
  page.texts.push(t);
  const el = addTextEl(page, t);
  setTimeout(() => el.querySelector('textarea').focus(), 0);
}

export function addTextEl(page, t) {
  const box = document.createElement('div');
  box.className = 'tb';
  box.innerHTML = `<div class="grip"><span class="mv" title="Drag to move">⠿ move</span><span class="rs" title="Drag to change width">⇔</span><button class="del" title="Delete" aria-label="Delete">✕</button></div><textarea spellcheck="true" rows="1"></textarea>`;
  const ta = box.querySelector('textarea');
  ta.value = t.t;
  boxEls.set(t, box);
  box._page = page; box._t = t;
  page.boxL.append(box);
  styleText(page, t);
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.addEventListener('input', () => { t.t = ta.value; fit(); page.changed(); });
  ta.addEventListener('focus', () => { box.classList.add('active'); st.activeText = { page, t }; });
  ta.addEventListener('blur', () => {
    box.classList.remove('active');
    if (st.activeText && st.activeText.t === t) st.activeText = null;
    if (!t.t.trim()) removeText(page, t);
  });
  box.querySelector('.del').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); t.t = ''; removeText(page, t); });
  dragHandle(page, box.querySelector('.mv'), t, (dx, dy) => { t.x = r1(t.x + dx); t.y = r1(t.y + dy); fitText(t); });
  dragHandle(page, box.querySelector('.rs'), t, dx => { t.w = r1(Math.max(60, t.w + dx)); fitText(t); });
  requestAnimationFrame(fit);
  return box;
}

function dragHandle(page, h, t, apply) {
  h.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    h.setPointerCapture(e.pointerId);
    let lx = e.clientX, ly = e.clientY;
    const mv = ev => { apply((ev.clientX - lx) / st.k, (ev.clientY - ly) / st.k); lx = ev.clientX; ly = ev.clientY; styleText(page, t); };
    const up = () => {
      h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up);
      t.y = r1(t.y + page.dyOf(t)); t.a = page.anchorAt(t.y + 10);       // re-anchor where it was dropped
      const below = zoneAt(page, 0, t.y + 10) === 'x';
      if (!st.contain || below || zoneOf(t) === 'x') {                     // it may have crossed into the other column, or below the text
        const sx = t.x + offX(zoneOf(t)), z = zoneAt(page, sx + t.w / 2, t.y + 10);
        t.z = z; t.x = r1(sx - offX(z));
      }
      styleText(page, t);
      page.changed(); boxEls.get(t).querySelector('textarea').focus();
    };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  });
}

export function styleText(page, t) {
  const box = boxEls.get(t); if (!box) return;
  const ta = box.querySelector('textarea');
  box.style.left = (t.x + offX(zoneOf(t))) + 'px'; box.style.width = t.w + 'px';
  ta.style.fontSize = t.s + 'px'; ta.style.color = inkColor(t.c);
  placeText(page, t);
  ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px';
}
// Keep a text box inside its column (when that setting is on).
function fitText(t) {
  if (!st.contain) return;
  const [a, b] = ZONE[zoneOf(t)];
  t.w = r1(Math.min(t.w, b - a));
  t.x = r1(Math.min(Math.max(t.x, a), b - t.w));
}
export function placeText(page, t) { const box = boxEls.get(t); if (box) box.style.top = (t.y + page.dyOf(t)) + 'px'; }
function removeText(page, t) {
  const i = page.texts.indexOf(t); if (i >= 0) page.texts.splice(i, 1);
  const box = boxEls.get(t); if (box && box.isConnected) box.remove();
  page.changed();
}
// Change the box being edited (size or color from the toolbar).
export function editActive(fn) {
  const a = st.activeText; if (!a) return;
  fn(a.t); styleText(a.page, a.t); a.page.changed();
  boxEls.get(a.t).querySelector('textarea').focus();
}
