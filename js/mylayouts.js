// Your own saved layouts, shown beside the starting ones (presets.js). Kept in IndexedDB "_layouts", so they sync
// with your account and are in backups: [{id, name, device, at, set: {localStorage key: value}, side, noMargin, study}].
// Only what shapes the screen is saved: no colors, notes, Bibles or writing settings. Pure except load/save at the end.
import { emit } from './core.js';
import { getMeta, putMeta } from './store.js';

// [key, its start value, name in the list of changes, {value: words}]. No name: covered by another line.
const onOff = { 1: 'on', 0: 'off' }, SIDE = { left: 'left', right: 'right', off: 'off' };
export const LAYOUT_KEYS = [
  ['ib.barHide', ''], ['ib.barAdd', ''], ['ib.simple', ''],
  ['ib.palette', 'bar', 'Pen tools', { bar: 'in the top bar', auto: 'docked beside the page', left: 'docked on the left', right: 'docked on the right' }],
  ['ib.ftMin', '0', 'Docked pen tools', { 1: 'folded away', 0: 'open' }],
  ['ib.barRow', 'one', 'Top bar', { one: 'one row', wrap: 'wraps, with labels' }],
  ['ib.autoHide', '0', 'Hide the top bar while reading', onOff],
  ['ib.stDock', 'auto', 'Study panel', { auto: 'placed by screen width', right: 'on the right', bottom: 'at the bottom' }],
  ['ib.stCompact', '1', 'Compact Study header', onOff],
  ['ib.fitText', '0', 'Fit text to width', onOff],
  ['ib.density', 'comfortable', 'Panel lists', { comfortable: 'comfortable', compact: 'compact' }],
  ['ib.rail', 'right', 'Scroll strip', SIDE], ['ib.thumb', null, 'Thumb eraser', SIDE],
  ['ib.viewOnly', '0', 'View only', onOff],
  ...['stW', 'stH', 'noteW', 'noteH', 'bothH', 'bothW'].map(k => ['ib.' + k, '', 'size']),
  ['ib.stShut', ''], ['ib.stStart', ''],
];
const OPENS = ['ib.stShut', 'ib.stStart'];                  // Study open or closed: changes all the time, so it never makes a layout "not in use"
const list = v => { try { return JSON.parse(v) || []; } catch (e) { return []; } };
const norm = (k, v, start) => (k === 'ib.barHide' || k === 'ib.barAdd' ? list(v).sort().join() : v ?? start ?? '');

// The screen as it is now. get(key) reads localStorage.
export function snapshot(get, { device, side, noMargin, study }) {
  const set = {};
  for (const [k] of LAYOUT_KEYS) { const v = get(k); if (v != null && !OPENS.includes(k)) set[k] = v; }
  if (!study) set['ib.stShut'] = '1'; else if (device === 'tablet') set['ib.stStart'] = '1';
  return { device, side, noMargin: !!noMargin, study: !!study, set };
}
// Everything the layout writes; null = back to the start value.
export const keysOf = l => Object.fromEntries(LAYOUT_KEYS.map(([k]) => [k, l.set[k] ?? null]));
// Settings that differ from the screen now: [[key, name, words for the new value]].
export const diff = (l, get) => LAYOUT_KEYS.filter(([k, start]) => !OPENS.includes(k) && k !== 'ib.simple' && norm(k, l.set[k], start) !== norm(k, get(k), start))
  .map(([k, start, name, words]) => [k, name, words && (words[l.set[k] ?? start] || l.set[k] || 'as it starts')]);
export const inUse = (l, get, now) => l.device === now.device && l.side === now.side && l.noMargin === !!now.noMargin && !diff(l, get).length;
// A name not used yet: "Study", "Study 2", …
export const freeName = (name, layouts, self) => { const has = n => layouts.some(l => l !== self && l.name.toLowerCase() === n.toLowerCase()); let n = name, i = 2; while (has(n)) n = `${name} ${i++}`; return n; };

export let layouts = [];
export async function loadLayouts() { layouts = (await getMeta('_layouts')) || []; emit('layouts'); }
export const saveLayouts = l => { layouts = l; emit('layouts'); return putMeta('_layouts', l); };
