// Olive Tree export parsing (no page or DOM code, so the self-test can load it): CSV rows, references,
// and sorting the export into work per chapter. olivetree.js does the importing.
import { B, refName, DEFAULT_HL } from './core.js';
import { clean } from './tags.js';

// Olive Tree highlighter name -> Scribble highlighter color (the default palette; ink keeps its hex).
const [YELLOW, RED, BLUE, GREEN, PINK] = DEFAULT_HL;
const HL_MAP = { yellow: YELLOW, green: GREEN, blue: BLUE, red: RED, pink: PINK, orange: RED, purple: PINK, 'important moments': RED, emphasis: PINK };
const COLOR_NAMES = { 'important moments': 'Important Moments', emphasis: 'Emphasis' };
const BOOK_ALIAS = { psalms: 'Psalm', 'song of songs': 'Song of Solomon', 'song of sol': 'Song of Solomon', canticles: 'Song of Solomon' };
const KINDS = { Devotional: 'Devotional', Questions: 'Question', 'Answered Questions': 'Answered question', Conversations: 'Conversation', 'Evangelism Messages': 'Evangelism', 'Non Bible': 'Note' };
// A title that's only a reference ("Luke 14:11 (NIV)", "NIV Jn 1:14", "Eph 2:8 — Eph 2:10") isn't worth a note.
const REF_TITLE = /^(?:[A-Z]{2,5} )?[1-3]? ?[A-Za-z]+(?: (?:of )?[A-Za-z]+)?\.? \d+(?::\d+)?(?:-\d+)?(?:\s*\S\s*[1-3]? ?[A-Za-z]+\.? \d+(?::\d+)?)?(?: \([A-Z0-9]+\))?$/;

const bookIdx = new Map(B.map((b, i) => [b.name.toLowerCase(), i]));
const findBook = name => { const n = name.trim().toLowerCase(); return bookIdx.get(BOOK_ALIAS[n]?.toLowerCase() ?? n); };

// RFC 4180 CSV (quoted fields with commas, quotes and newlines).
export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

// "John:3:16" -> {b, c (0-based), v}; "Jude 21" / "2 John 6" (one-chapter books) -> chapter 1. null if unusable.
export function parseRef(s) {
  s = (s || '').trim();
  let m = s.match(/^(.+):(\d+):(\d+)$/), b, c, v;
  if (m) { b = findBook(m[1]); c = +m[2] - 1; v = +m[3]; }
  else if ((m = s.match(/^(.+?) (\d+)$/)) && findBook(m[1]) != null && B[findBook(m[1])].ch.length === 1) { b = findBook(m[1]); c = 0; v = +m[2]; }
  else return null;
  if (b == null || c < 0 || c >= B[b].ch.length || v < 1) return null;
  return { b, c, v };
}

const hashId = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return 'ot' + (h >>> 0).toString(36); };
const dateOf = s => (s || '').slice(0, 10);
export const chapIdx = (b, c) => b * 1000 + c;

// Read the export and sort it into work per chapter. Returns {work: Map(chapIdx -> {b, c, hl: [], notes: []}), tags, ribbons, skipped}.
export function plan(rows) {
  const work = new Map(), tags = [], ribbons = [], skipped = { log: 0, sermon: 0, noref: 0, badref: [] };
  const at = (b, c) => { const k = chapIdx(b, c); if (!work.has(k)) work.set(k, { b, c, hl: [], notes: [] }); return work.get(k); };
  for (const r of rows) {
    const cat = r.category_name || '', type = r.type || '';
    if (/Reading Log/.test(cat)) { skipped.log++; continue; }
    if (/Church Service/.test(cat)) { skipped.sermon++; continue; }
    if (!r.reference_start) { skipped.noref++; continue; }
    const a = parseRef(r.reference_start), z = parseRef(r.reference_end) || a;
    if (!a) { skipped.badref.push(`${r.reference_start} (${r.title || type})`); continue; }
    const id = hashId([type, r.reference_start, r.reference_end, r.date_created, r.title].join('|'));
    const title = (r.title || '').trim(), custom = title && !REF_TITLE.test(title);
    if (type === 'Book Ribbon') { ribbons.push({ id, ...a, title }); continue; }
    if (r.tags) for (const t of r.tags.split(',')) if (clean(t)) tags.push({ ...a, t: clean(t) });
    if (type === 'Highlight') {
      const color = HL_MAP[(r.highlighter_name || '').trim().toLowerCase()] || YELLOW;
      const name = COLOR_NAMES[(r.highlighter_name || '').trim().toLowerCase()];
      // Split ranges that run into later chapters: each chapter gets its part.
      const end = z.b === a.b && (z.c > a.c || (z.c === a.c && z.v >= a.v)) ? z : a;
      for (let c = a.c; c <= end.c; c++) at(a.b, c).hl.push({ id, color, name, v0: c === a.c ? a.v : 1, v1: c === end.c ? end.v : 999 });
      if (custom) at(a.b, a.c).notes.push({ id: id + 'n', v: a.v, t: `${title}\n\n— Olive Tree highlight, ${dateOf(r.date_created)}` });
      continue;
    }
    // A note of some kind.
    const sub = cat.split(':').slice(1).pop() || '', kind = KINDS[sub] || 'Note';
    const body = (r.content || '').trim();
    const range = () => (z.c !== a.c || z.v !== a.v) ? ` (${refName(a.b, a.c)}:${a.v}–${z.c !== a.c ? (z.c + 1) + ':' : ''}${z.v})` : '';
    const text = [custom ? title : '', body, `— Olive Tree ${kind.toLowerCase()}${range()}, ${dateOf(r.date_created)}`].filter(Boolean).join('\n\n');
    at(a.b, a.c).notes.push({ id, v: a.v, t: text });
  }
  return { work, tags, ribbons, skipped };
}

