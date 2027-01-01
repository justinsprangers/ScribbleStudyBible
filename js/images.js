// Images on the page (photos, maps, diagrams), placed in the margin by default.
//   Chapter record: imgs: [{id, x, y, w, h, z, a, ink}] (ink: handwriting from a PDF import, drawn without a frame) (saved page coordinates like a text box; a = verse anchor)
//   Picture data: IndexedDB "_img/<id>" = {data: 'data:image/...'} (its own record, so a chapter page stays small
//   and each picture syncs as one item). Shrunk to at most 1000 px on the long side when added.
// Add: ⋯ More → Add a picture (file picker: photos/camera on a tablet) or paste an image (Ctrl+V).
// Move/resize/delete: with the Lasso tool, tap a picture: drag it, drag the corner, or ✕. With other tools
// pictures let ink through, so you can write over them.
import { $, st, offX, ask, toast } from './core.js';
import { getMeta, putMeta, deleteKeys } from './store.js';

const MAX = 1000;
const urls = new Map();                       // id -> data URL (loaded once)
const dataOf = async id => { if (!urls.has(id)) urls.set(id, getMeta('_img/' + id).then(r => r && r.data).catch(() => null)); return urls.get(id); };

// ---- page side (page.js calls these)
export function addImgEls(page) {
  page.imgL.innerHTML = '';
  page.imgsReady = Promise.all(page.imgs.map(im => addImgEl(page, im)));
}
async function addImgEl(page, im) {
  const d = document.createElement('div');
  d.className = 'pimg' + (im.ink ? ' ink' : ''); d.dataset.id = im.id;   // ink = handwriting brought in from a PDF: no frame
  d.innerHTML = '<img alt="" draggable="false"><span class="pgrip" title="Drag to resize"></span><button class="pdel" title="Delete picture" aria-label="Delete picture">✕</button>';
  page.imgL.append(d);
  placeImg(page, im);
  wire(page, im, d);
  const src = await dataOf(im.id);
  const img = d.querySelector('img');
  if (src) { img.src = src; await img.decode().catch(() => {}); } else d.classList.add('missing');
}
export function placeImg(page, im) {
  const d = page.imgL.querySelector(`[data-id="${im.id}"]`); if (!d) return;
  Object.assign(d.style, { left: im.x + offX(im.z || 'm') + 'px', top: im.y + page.dyOf(im) + 'px', width: im.w + 'px', height: im.h + 'px' });
}
export const imgsBottom = page => Math.max(0, ...page.imgs.map(im => im.y + page.dyOf(im) + im.h));

// Lasso tool only: tap to select, drag to move, corner to resize (keeps its shape), ✕ to delete.
function wire(page, im, d) {
  d.addEventListener('pointerdown', e => {
    if (st.tool !== 'lasso' || page.ro) return;
    e.stopPropagation(); e.preventDefault();
    page.el.ownerDocument.querySelectorAll('.pimg.sel').forEach(x => x !== d && x.classList.remove('sel'));
    d.classList.add('sel');
    if (e.target.closest('.pdel')) return;
    const resize = !!e.target.closest('.pgrip'), sx = e.clientX, sy = e.clientY, o = { x: im.x, y: im.y, w: im.w, h: im.h };
    d.setPointerCapture && d.setPointerCapture(e.pointerId);
    const mv = ev => {
      const dx = (ev.clientX - sx) / st.k, dy = (ev.clientY - sy) / st.k;
      if (resize) { im.w = Math.max(60, Math.round(o.w + dx)); im.h = Math.round(o.h * im.w / o.w); }
      else { im.x = Math.round(o.x + dx); im.y = Math.round(o.y + dy); }
      placeImg(page, im);
    };
    const up = () => {
      d.removeEventListener('pointermove', mv); d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up);
      if (im.x !== o.x || im.y !== o.y || im.w !== o.w) {
        // Re-anchor to the verse it now sits beside (stored y relative to the page without the anchor shift).
        im.y = im.y + page.dyOf(im); const a = page.anchorAt(im.y); im.a = a ? { v: +a.v, y: a.y } : undefined; im.y = im.y - page.dyOf(im);
        page.changed(); page.fit();
      }
    };
    d.addEventListener('pointermove', mv); d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
  });
  d.querySelector('.pdel').onclick = async e => {
    e.stopPropagation();
    if (!(await ask('Delete this picture from the page?', { ok: 'Delete' }))) return;
    page.imgs = page.imgs.filter(x => x !== im); d.remove();
    await deleteKeys(['_img/' + im.id]); urls.delete(im.id);
    page.changed(); page.fit();
  };
}
document.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('.pimg')) document.querySelectorAll('.pimg.sel').forEach(x => x.classList.remove('sel')); }, true);

// ---- adding
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, MAX / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  let data = c.toDataURL('image/webp', 0.82);
  if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.82);
  return { data, w, h };
}
export async function insertImage(file) {
  if (!file || !/^image\//.test(file.type)) return;
  const { currentPage, here } = await import('./viewer.js');
  const page = currentPage();
  if (!page || page.ro) { toast('Open a notebook page to add a picture'); return; }
  let pic; try { pic = await shrink(file); } catch (e) { toast("Couldn't read that picture"); return; }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await putMeta('_img/' + id, { data: pic.data });
  urls.set(id, Promise.resolve(pic.data));
  // In the margin beside the verse at the top of the screen.
  const f = here(), vy = (f && f.b === page.b && f.c === page.c && page.vy[f.v]) || 120;
  const w = 340, h = Math.round(pic.h * w / pic.w), y = Math.round(vy);
  const a = page.anchorAt(y);
  const im = { id, x: 30, y, w, h, z: 'm', a: a ? { v: +a.v, y: a.y } : undefined };
  page.imgs.push(im);
  await addImgEl(page, im);
  page.changed(); page.fit();
  (await import('./ui.js')).setTool('lasso');
  page.imgL.querySelector(`[data-id="${id}"]`).classList.add('sel');
  toast('Picture added. With the Lasso, drag it to move it or its corner to resize it.');
}
const inp = $('#imgFile');
$('#imgBtn').onclick = () => inp.click();
if (inp) inp.onchange = () => { const f = inp.files[0]; inp.value = ''; insertImage(f); };
document.addEventListener('paste', e => {
  if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
  const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => /^image\//.test(x.type));
  if (f) { e.preventDefault(); insertImage(f); }
});
