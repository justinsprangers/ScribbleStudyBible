// Matching one pen's pressure to another's (used by pen.js).
// A profile is the light, usual and firm pressure of a written line (10th, 50th and 90th percentile, 0 to 1).
export function profile(samples) {
  const s = samples.filter(p => p > 0).sort((a, b) => a - b);
  if (!s.length) return [0.5, 0.5, 0.5];                     // a pen without pressure
  return [0.1, 0.5, 0.9].map(f => Math.round(s[Math.round((s.length - 1) * f)] * 1000) / 1000);
}
// Hardly any difference between light and firm: stretching that would only turn noise into wobbly lines.
export const flatPen = q => q[2] - q[0] < 0.08;

// Pressure of this pen (profile q) -> what the model pen (profile m) reports for the same hand.
export function correction(q, m) {
  const pts = [[0, 0]];
  for (const i of flatPen(q) ? [1] : [0, 1, 2]) {
    const [x, y] = pts[pts.length - 1];
    if (q[i] - x >= 0.02) pts.push([q[i], Math.max(y, m[i])]);
  }
  const [lx, ly] = pts[pts.length - 1];
  if (lx < 1) pts.push([1, Math.max(ly, Math.min(1, ly + (1 - lx) * Math.min(1.5, lx ? ly / lx : 1)))]);   // harder than usual: carry on gently
  return p => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (p <= x1) return y0 + (y1 - y0) * (p - x0) / (x1 - x0);
    }
    return pts[pts.length - 1][1];
  };
}
