// The eraser's circle: shows exactly where the eraser reaches, on a page or in a sticky note, while it touches and
// while a pen or mouse hovers with the eraser picked. Ink is erased when the circle touches it (ERASE_PX / NOTE_R).
import { st, on, thumb, penState, hoverButton, penArmed } from './core.js';

export const ERASE_PX = 10.8;                                 // eraser radius on screen, at up to 150% zoom
export const eraseR = () => ERASE_PX / Math.min(st.k, 1.5);   // the same in page units
export const NOTE_R = 10;                                     // in a sticky note, in its own units

const ring = document.createElement('div');
ring.id = 'eraseRing'; ring.hidden = true; ring.setAttribute('aria-hidden', 'true');
document.body.append(ring);
const hide = () => { ring.hidden = true; };

// Radius in screen px at this spot, or 0 where nothing can be erased.
function radiusAt(e) {
  const t = e.target.closest ? e.target : document.body;
  if (t.closest('#note')) {
    const svg = document.querySelector('#note .nsvg'), r = svg && svg.getBoundingClientRect();
    return r && r.width && e.clientY >= r.top && e.clientY <= r.bottom ? NOTE_R * r.width / svg.viewBox.baseVal.width : 0;
  }
  return t.closest('#scroll') && !st.readOnly ? eraseR() * st.k : 0;
}
function show(e) {
  const cl = document.body.classList;
  const erasing = st.tool === 'erase' || (e.pointerType !== 'touch' && thumb.held) || (e.pointerType === 'pen' && (!!(e.buttons & 34) || penState.erasing || hoverButton(e) || (!penState.down && penArmed(e))));
  const scrolls = e.pointerType === 'touch' && (!e.buttons || !cl.contains('fingerink'));   // this finger scrolls
  const r = erasing && !scrolls && !cl.contains('viewonly') ? radiusAt(e) : 0;
  if (!r) return hide();
  ring.hidden = false;
  ring.style.width = ring.style.height = 2 * r + 'px';
  ring.style.transform = `translate(${e.clientX - r}px, ${e.clientY - r}px)`;
}
for (const t of ['pointerdown', 'pointermove']) addEventListener(t, show, { capture: true, passive: true });
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') hide(); }, true);
addEventListener('pointercancel', hide, true);
document.addEventListener('pointerleave', hide);
on('tool', hide);
