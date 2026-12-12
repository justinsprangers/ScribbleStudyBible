// Stroke shapes: raw points [x, y, pressure, ...] -> SVG path data.
import { f1, inkColor } from './core.js';

// Smooth the raw points (exponential moving average), keeping the exact last point.
function smooth(p) {
  const out = [];
  let x = p[0], y = p[1], pr = p[2];
  out.push([x, y, pr]);
  for (let i = 3; i < p.length; i += 3) {
    x += (p[i] - x) * 0.55; y += (p[i + 1] - y) * 0.55; pr += (p[i + 2] - pr) * 0.3;
    out.push([x, y, pr]);
  }
  if (p.length > 3) out.push([p[p.length - 3], p[p.length - 2], pr]);
  return out;
}
// Quadratic curve through the midpoints of a polyline (continues an open path).
function curve(pts) {
  let d = '';
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    d += `Q${f1(a[0])} ${f1(a[1])} ${f1((a[0] + b[0]) / 2)} ${f1((a[1] + b[1]) / 2)}`;
  }
  const z = pts[pts.length - 1];
  return d + `L${f1(z[0])} ${f1(z[1])}`;
}
// Pen: a filled outline whose width follows pen pressure, with round ends.
export function penD(p, size) {
  const P = smooth(p), n = P.length;
  const rad = i => size * (0.3 + 0.9 * P[i][2]) / 2;
  let len = 0;
  for (let i = 1; i < n; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  if (n < 2 || len < 0.5) {
    const r = rad(0);
    return `M${f1(P[0][0] - r)} ${f1(P[0][1])}a${f1(r)} ${f1(r)} 0 1 0 ${f1(2 * r)} 0a${f1(r)} ${f1(r)} 0 1 0 ${f1(-2 * r)} 0Z`;
  }
  const L = [], R = [];
  let nx = 0, ny = 0;
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l > 1e-6) { nx = -dy / l; ny = dx / l; }
    const r = rad(i);
    L.push([P[i][0] + nx * r, P[i][1] + ny * r]);
    R.push([P[i][0] - nx * r, P[i][1] - ny * r]);
  }
  const re = f1(rad(n - 1)), rs = f1(rad(0));
  R.reverse();
  return `M${f1(L[0][0])} ${f1(L[0][1])}` + curve(L) +
    `A${re} ${re} 0 0 1 ${f1(R[0][0])} ${f1(R[0][1])}` + curve(R) +
    `A${rs} ${rs} 0 0 1 ${f1(L[0][0])} ${f1(L[0][1])}Z`;
}
// Highlighter: a smoothed center line, drawn with a wide stroke under the text.
export function hlD(p) {
  const P = smooth(p);
  if (P.length < 2) return `M${f1(P[0][0])} ${f1(P[0][1])}l0.1 0`;
  return `M${f1(P[0][0])} ${f1(P[0][1])}` + curve(P);
}
export const strokeD = s => s.t === 'hl' ? hlD(s.p) : penD(s.p, s.w);

export function bbox(p) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < p.length; i += 3) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); }
  return [a, b, c, d];
}

// A path element for a stroke (highlighter = wide stroke, pen = filled outline). Path data is set later when live.
export function makePath(s, live) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  if (s.t === 'hl') {
    el.setAttribute('fill', 'none'); el.setAttribute('stroke', inkColor(s.c, true)); el.setAttribute('stroke-width', s.w);
    el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round');
  } else el.setAttribute('fill', inkColor(s.c));
  if (!live) el.setAttribute('d', strokeD(s));
  return el;
}

// "Hold to straighten": after a pause, a freehand stroke becomes a line from its start to the pen.
export const HOLD_MS = 550;
export function pathLength(p) {
  let L = 0;
  for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]);
  return L;
}
// A 2-point line from the stroke's start to (x, y); snaps level when nearly horizontal.
export function lineTo(p, x, y, tol = 0.12) {
  if (Math.abs(y - p[1]) < Math.abs(x - p[0]) * tol) y = p[1];
  const pr = p.length > 3 ? p.filter((_, i) => i % 3 === 2).reduce((a, b) => a + b, 0) / (p.length / 3) : p[2];
  return [p[0], p[1], Math.round(pr * 100) / 100, Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100];
}

// ---- scribble out (page and sticky notes)
// Scribble out: a quick back-and-forth zigzag (5+ sharp turns, the path far longer than its box).
function isScribble(p) {
  const n = p.length / 3; if (n < 12) return false;
  const bb = bbox(p), w = bb[2] - bb[0], h = bb[3] - bb[1];
  if (Math.max(w, h) < 12 || pathLength(p) < 3.5 * Math.hypot(w, h)) return false;
  // count sharp reversals along the main axis
  const ax = w >= h ? 0 : 1, minAmp = Math.max(w, h) * 0.3;
  let dir = 0, ext = p[ax], turns = 0;
  for (let i = 3; i < p.length; i += 3) {
    const v = p[i + ax];
    if (!dir) { if (Math.abs(v - ext) >= minAmp) { dir = Math.sign(v - ext); ext = v; } else if (Math.abs(v - p[ax]) < 1) ext = p[ax]; continue; }
    if ((v - ext) * dir > 0) ext = v;
    else if ((ext - v) * dir >= minAmp) { turns++; dir = -dir; ext = v; }
  }
  return turns >= 5;
}

// A scribble anywhere in the stroke counts: scribble in one spot, then keep going with a line, and the
// whole path erases what it touches. Look at stretches of the stroke for one that is a scribble.
export function hasScribble(p) {
  if (isScribble(p)) return true;
  const n = p.length / 3, step = Math.max(1, Math.floor(n / 60));
  for (let i = 0; i + 12 <= n; i += step)
    for (let j = i + 12; j <= n; j += step) {
      const q = p.slice(i * 3, j * 3);
      if (isScribble(q)) return true;
      if (pathLength(q) > 1500) break;
    }
  return false;
}

export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
