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
// reach = how far the color goes past the pen at both ends.
export function hlD(p, reach = 0) {
  const P = smooth(p);
  if (P.length < 2) return `M${f1(P[0][0] - reach)} ${f1(P[0][1])}l${f1(Math.max(0.1, reach * 2))} 0`;
  if (reach) {
    // Direction at an end: from a point a few units in, so a wobble at the tip doesn't turn it.
    const out = (e, rest) => { const q = rest.find(q => Math.hypot(e[0] - q[0], e[1] - q[1]) > 4) || rest[rest.length - 1], d = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1; return [e[0] + (e[0] - q[0]) / d * reach, e[1] + (e[1] - q[1]) / d * reach, ...e.slice(2)]; };
    const n = P.length, a = out(P[0], P.slice(1)), b = out(P[n - 1], P.slice(0, -1).reverse());
    P[0] = a; P[n - 1] = b;
  }
  return `M${f1(P[0][0])} ${f1(P[0][1])}` + curve(P);
}
// Highlighter ends (s.f): none = square caps, half the width past the pen (before v126); 1 = exactly at the pen
// (v126-v132, and phone highlights snapped to words); 2 = a quarter of the width past it (v133+).
export const hlReach = s => s.f === 2 ? s.w / 4 : 0;
export const strokeD = s => s.t === 'hl' ? hlD(s.p, hlReach(s)) : penD(s.p, s.w);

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
    el.setAttribute('stroke-linecap', s.f ? 'butt' : 'square'); el.setAttribute('stroke-linejoin', 'round');   // flat ends; how far they reach: hlReach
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
// Word snap (phone highlights): edges = [[x0, x1], …] of the words on the line; a = where the stroke started,
// b = where it is now. Returns [start, end] moved out to the edges of the words nearest a and b, in the
// stroke's direction (left to right: start of a's word to end of b's word; right to left the other way round).
export function snapSpan(edges, a, b) {
  if (!edges.length) return [a, b];
  const near = x => { let best = edges[0], bd = Infinity; for (const e of edges) { const d = x < e[0] ? e[0] - x : x > e[1] ? x - e[1] : 0; if (d < bd) { bd = d; best = e; } } return best; };
  const ea = near(a), eb = near(b);
  return b >= a ? [ea[0], eb[1]] : [ea[1], eb[0]];
}

// A highlight too short to be meant (a tap or a slip of the pen): not kept. The narrowest word is ~8 units.
export const HL_MIN = 5;
export const tinyHl = s => { const b = bbox(s.p); return s.t === 'hl' && Math.hypot(b[2] - b[0], b[3] - b[1]) < HL_MIN; };
export function lineTo(p, x, y, tol = 0.12) {
  if (Math.abs(y - p[1]) < Math.abs(x - p[0]) * tol) y = p[1];
  const pr = p.length > 3 ? p.filter((_, i) => i % 3 === 2).reduce((a, b) => a + b, 0) / (p.length / 3) : p[2];
  return [p[0], p[1], Math.round(pr * 100) / 100, Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100];
}

// ---- scribble out (page and sticky notes)
// Scribble out: at least SCRIBBLE_PASSES back-and-forth passes on top of one another (each covering most
// of the scribble's width, all overlapping the same stretch), the path far longer than its box. Joined
// handwriting ("above", "minimum") has reversals too, but its passes march along instead of overlapping.
export const SCRIBBLE_PASSES = 5;
// strict: every pass covers 70%+ of the width and they all share 60%+ of it (one spot); loose: 55% / 40%.
function isScribble(p, strict) {
  const cover = strict ? 0.7 : 0.55, share = strict ? 0.6 : 0.4;
  const n = p.length / 3; if (n < 12) return false;
  const bb = bbox(p), w = bb[2] - bb[0], h = bb[3] - bb[1];
  if (Math.max(w, h) < 12 || pathLength(p) < 3.5 * Math.hypot(w, h)) return false;
  // Turning points along the main axis (a reversal must go back at least 30% of the width).
  const ax = w >= h ? 0 : 1, span = Math.max(w, h), minAmp = span * 0.3;
  const ends = [p[ax]];
  let dir = 0, ext = p[ax];
  for (let i = 3; i < p.length; i += 3) {
    const v = p[i + ax];
    if (!dir) { if (Math.abs(v - ext) >= minAmp) dir = Math.sign(v - ext); ext = dir ? v : ext; continue; }
    if ((v - ext) * dir > 0) ext = v;
    else if ((ext - v) * dir >= minAmp) { ends.push(ext); dir = -dir; ext = v; }
  }
  ends.push(ext);
  // Longest run of consecutive passes that each cover 55%+ of the width and all share 40%+ of it.
  let run = 0, lo = -Infinity, hi = Infinity;
  for (let k = 1; k < ends.length; k++) {
    const a = Math.min(ends[k - 1], ends[k]), b = Math.max(ends[k - 1], ends[k]);
    if (b - a < span * cover) { run = 0; lo = -Infinity; hi = Infinity; continue; }
    const nlo = Math.max(lo, a), nhi = Math.min(hi, b);
    if (run && nhi - nlo < span * share) { run = 1; lo = a; hi = b; continue; }
    run++; lo = nlo; hi = nhi;
    if (run >= SCRIBBLE_PASSES) return true;
  }
  return false;
}

// Modes (Settings "Scribble out to erase", ib.scribble):
//  strict (default): the stroke has to START with 5 passes over one spot; after that you may keep the pen
//    down and draw a line, and the whole path erases what it touches. A scribble-like bit in the middle
//    of a word never counts.
//  loose: a scribble anywhere in the stroke counts (the pre-v83 behavior).
export const scribbleMode = () => { const v = localStorage.getItem('ib.scribble'); return v === '0' ? 'off' : v === 'loose' ? 'loose' : 'strict'; };
export function hasScribble(p, mode = 'strict') {
  const strict = mode !== 'loose';
  if (isScribble(p, strict)) return true;
  const n = p.length / 3, step = Math.max(1, Math.floor(n / 60));
  for (let i = 0; i + 12 <= n && !(strict && i > 0); i += step)
    for (let j = i + 12; j <= n; j += step) {
      const q = p.slice(i * 3, j * 3);
      if (isScribble(q, strict)) return true;
      if (pathLength(q) > 1500) break;
    }
  return false;
}

export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

// ---- a lasso that runs off the screen (lasso.js); w, h = the window's size, all in screen px
const EDGE = 28, OUT = 60;   // how near counts as at the edge; how far past it the loop is taken
export function edgeOf(x, y, w, h, near = EDGE) {
  const d = { left: x, right: w - x, top: y, bottom: h - y }, k = Object.keys(d).reduce((a, b) => d[b] < d[a] ? b : a);
  return d[k] <= near ? k : null;
}
export const pastEdge = (side, x, y, w, h) => side === 'left' ? [-OUT, y] : side === 'right' ? [w + OUT, y] : side === 'top' ? [x, -OUT] : [x, h + OUT];
// The way round outside the screen from where the pen left to where it came back (with the corner between two sides).
export function around(a, b, w, h) {
  const out = [pastEdge(a.side, a.x, a.y, w, h)], sides = [a.side, b.side], across = s => s === 'left' || s === 'right';
  if (b.side) {
    if (across(a.side) !== across(b.side)) out.push([sides.includes('left') ? -OUT : w + OUT, sides.includes('top') ? -OUT : h + OUT]);
    out.push(pastEdge(b.side, b.x, b.y, w, h));
  }
  return out;
}
