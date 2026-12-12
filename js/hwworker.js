// Handwriting recognition worker (handwriting.js starts it). Runs Microsoft's TrOCR "small handwritten" model
// (Xenova/trocr-small-handwritten, MIT, ~63 MB, downloaded once and cached by the browser) with Transformers.js,
// off the main thread so writing never stutters. Messages:
//   {id, cmd: 'load'}                       -> {id, ok} (progress messages {id, progress: 0-100} while downloading)
//   {id, cmd: 'read', lines: [[p, p, ...]]} -> {id, ok, out: ['text', ...]}   (p = flat [x, y, pressure, ...])
const TFJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const MODEL = 'Xenova/trocr-small-handwritten';
let T, reader;

// One line of ink -> a black-on-white image, ink scaled to about 48 px tall.
function draw(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of strokes) for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const k = Math.min(3, 48 / Math.max(12, y1 - y0)), pad = 12;
  const w = Math.min(1600, Math.ceil((x1 - x0) * k + pad * 2)), h = Math.ceil((y1 - y0) * k + pad * 2);
  const cv = new OffscreenCanvas(Math.max(w, 32), Math.max(h, 32)), g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  g.strokeStyle = '#000'; g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const p of strokes) {
    g.beginPath();
    g.moveTo((p[0] - x0) * k + pad, (p[1] - y0) * k + pad);
    if (p.length <= 3) g.lineTo((p[0] - x0) * k + pad + 0.1, (p[1] - y0) * k + pad);
    for (let i = 3; i < p.length; i += 3) g.lineTo((p[i] - x0) * k + pad, (p[i + 1] - y0) * k + pad);
    g.stroke();
  }
  const d = g.getImageData(0, 0, cv.width, cv.height);
  return new T.RawImage(d.data, cv.width, cv.height, 4);
}

self.onmessage = async e => {
  const { id, cmd, lines } = e.data;
  try {
    if (cmd === 'load') {
      T ||= await import(TFJS);
      T.env.allowLocalModels = false;
      reader ||= await T.pipeline('image-to-text', MODEL, {
        dtype: 'q8',
        progress_callback: p => { if (p.status === 'progress' && p.file && p.file.endsWith('.onnx')) postMessage({ id, progress: Math.round(p.progress) }); },
      });
      postMessage({ id, ok: true });
    } else if (cmd === 'read') {
      const out = [];
      for (const strokes of lines) {
        const r = await reader(draw(strokes), { max_new_tokens: 40 });
        out.push(((r && r[0] && r[0].generated_text) || '').trim());
      }
      postMessage({ id, ok: true, out });
    }
  } catch (err) { postMessage({ id, error: err.message || String(err) }); }
};
