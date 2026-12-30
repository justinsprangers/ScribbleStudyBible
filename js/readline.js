// How far down the screen (px) the reader is taken to be: the middle, sliding toward the edge near the very top and
// bottom. top = scrollTop, h = the page area's height, max = the most it can scroll. Used by viewer.js reading().
export function readLine(top, h, max) {
  const lead = Math.min(h / 2, 100 + top), left = max - top;
  return Math.max(lead, left < h / 2 ? h - 100 - left : 0);
}
