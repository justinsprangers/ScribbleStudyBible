// One chapter page: its text, ink layers, text boxes, sticky notes, bookmark tabs, verse positions, saving.
// The page is laid out 1080 px wide (PAGE_W) and scaled by the viewer (transform), so line breaks never change
// and everything inside is in "page units".
// Stacking: margin, highlights, text, pen ink, text boxes, sticky notes.
import { B, PAGE_W, st, r1, f1, inkKey, refName, offX, zoneOf, emit, els, esc } from './core.js';
import { chapterVerses, trById, isRtl, langOf, loadBook } from './translations.js';
import { viaHtml, keptNote } from './apibible.js';
import { makePath, segDist, bbox, hlReach } from './geometry.js';
import { loadRecord, saveRecord, remoteBase } from './store.js';
import { withIds } from './merge.js';
import { guarded } from './asks.js';
import { addTextEl, placeText, plainText } from './textboxes.js';
import { addNoteEl, placeNote, plainNote, ICON } from './notes.js';
import { marksIn } from './marks.js';
import { addImgEls, placeImg, imgsBottom } from './images.js';

const XPAGE = 1200;          // one "page" of added writing space, in page units
const XLINE = 33.6;          // one ruled line (matches the .xspace background)
const XSTEPS = [[XLINE * 5, '5 lines'], [XLINE * 10, '10 lines'], [XPAGE / 2, '½ page'], [XPAGE, '1 page']];

// A stroke's covered words (s.q) are missing or from v120 (no word positions yet).
export const needsWords = s => !s.q || s.q.some(x => x.length < 4);

// Other notebooks shown on the page (others.js sets these): load(page) before it is drawn, draw(page) after.
export const overlay = { load: null, draw: null };

export class ChapterPage {
  constructor(b, c) {
    this.b = b; this.c = c; this.nb = st.nb; this.tr = st.nbTr; this.key = inkKey(st.nb, b, c); this.ro = !!st.readOnly;
    this.strokes = []; this.texts = []; this.notes = []; this.vy = {};
    this.h = 0; this.dirty = false; this.extra = 0; this.imgs = []; this.imgsReady = Promise.resolve();   // extra = added writing space below the text (page units)
    const el = this.el = document.createElement('div');
    el.className = 'page';
    el.innerHTML = `<div class="margin"><svg class="mlines" aria-hidden="true"><rect width="100%" height="100%" fill="url(#mlinePat)"/></svg></div><svg class="layer hlL" width="${PAGE_W}" height="100"></svg>` +
      `<h1 class="title">${refName(b, c)}${this.tr !== 'bsb' || st.nb !== 'main' ? ` <small>${esc(st.nbLabel || '')}</small>` : ''}</h1><div class="text"></div>` +
      `<div class="imgL"></div><svg class="layer penL" width="${PAGE_W}" height="100"></svg><div class="boxes"></div><div class="notes"></div>`;
    this.text = el.querySelector('.text');
    this.hlL = el.querySelector('.hlL'); this.penL = el.querySelector('.penL');
    this.boxL = el.querySelector('.boxes'); this.noteL = el.querySelector('.notes'); this.imgL = el.querySelector('.imgL');
    if (this.tr === 'bsb') this.text.innerHTML = B[b].ch[c].map(([k, h]) => k === 'h' ? `<h2>${h}</h2>` : `<p class="${k}">${h}</p>`).join('');
  }

  // Another translation: its verses laid out in the BSB's paragraphs and headings, so the page reads
  // the same way (verses the BSB leaves out, like Matt 17:21 in the KJV, follow the verse before them).
  async loadText() {
    try {
      const { verses, notes, copyright, src, notice, saved } = await chapterVerses(this.tr, this.b, this.c);
      this.fnotes = notes || {};
      const have = new Set(Object.keys(verses).map(Number)), bsb = new Set();
      const blocks = B[this.b].ch[this.c];
      for (const [, h] of blocks) for (const m of h.matchAll(/data-v="(\d+)"/g)) bsb.add(+m[1]);
      const sup = v => `<sup data-v="${v}">${v}</sup>`;
      let html = '';
      for (const [k, h] of blocks) {
        if (k === 'h') { html += `<h2>${h}</h2>`; continue; }
        const vs = [...h.matchAll(/data-v="(\d+)"/g)].map(m => +m[1]);
        if (!vs.length) continue;
        let inner = '';
        for (const v of vs) {
          inner += sup(v) + (verses[v] || '') + ' ';
          for (let n = v + 1; have.has(n) && !bsb.has(n); n++) inner += sup(n) + verses[n] + ' ';
        }
        html += `<p class="${k}">${inner.trim()}</p>`;
      }
      if (notice) html += `<p class="tcopy">${notice}</p>`;
      if (copyright) html += `<p class="tcopy">${esc(trById(this.tr).name)}: ${esc(copyright)} ${viaHtml(src || trById(this.tr).src)} ${keptNote({ saved })}</p>`;
      this.text.innerHTML = html;
      this.text.lang = langOf(this.tr, this.b);
      if (isRtl(this.tr, this.b)) this.text.dir = 'rtl';
    } catch (e) {
      this.text.innerHTML = `<p class="tfail">${esc(e.message === '404' || /^\d+$/.test(e.message) ? `Couldn't load the ${trById(this.tr).name} for this chapter. It downloads the first time you open each book; check your connection.` : e.message)}</p>`;
    }
  }

  async load() {
    if (this.tr !== 'bsb') await this.loadText();
    if (!this.ro) remoteBase.delete(this.key);
    const rec = this.ro ? null : await loadRecord(this.key);   // "Just read": no notebook, no ink
    this.strokes = rec ? rec.strokes || [] : [];
    this.texts = rec ? withIds(rec.texts) : [];
    this.notes = rec ? rec.notes || [] : [];
    this.extra = rec ? rec.extra || 0 : 0;
    this.imgs = rec ? rec.imgs || [] : [];
  }
  // Call once the element is in the document.
  render() {
    this.measure();
    for (const s of this.strokes) this.addStrokeEl(s);
    for (const t of this.texts) addTextEl(this, t);
    for (const n of this.notes) addNoteEl(this, n);
    addImgEls(this);
    this.renderMarks();
    this.fillSpans();
    this.markFootnotes();
  }
  // The translation's footnotes (BSB: texts/fn, build_footnotes.py; online Bibles: sent with the text): a dot on the
  // verse number, drawn outside the text flow so nothing moves. Tapping the number shows them (footnotes.js).
  markFootnotes() {
    (this.tr === 'bsb' ? loadBook('fn', this.b).then(fn => fn[this.c] || {}) : Promise.resolve(this.fnotes || {})).then(fn => {
      this.fnotes = fn;
      for (const v of Object.keys(fn)) {
        const s = this.text.querySelector(`sup[data-v="${v}"]`);
        if (s) { s.classList.add('hasfn'); s.title = 'This verse has a footnote (tap the number to see it)'; }
      }
    }).catch(() => {});
  }

  // Verse positions (page units, from layout, so zoom doesn't matter) and anything that depends on them.
  measure() {
    this.vy = {};
    const top = this.el.getBoundingClientRect().top;
    this.vx = {};
    const left = this.el.getBoundingClientRect().left;
    for (const s of this.text.querySelectorAll('sup[data-v]')) {
      const r = s.getBoundingClientRect();
      this.vy[s.dataset.v] = r1((r.top - top) / st.k); this.vx[s.dataset.v] = r1((r.left - left) / st.k);
    }
    this.lineH = parseFloat(getComputedStyle(this.text).lineHeight) || 30;
    // Make the page tall enough for ink written below the last verse.
    let bottom = 0;
    for (const s of this.strokes) bottom = Math.max(bottom, s.bb[3] + this.dyOf(s) + s.w);
    for (const t of this.texts) bottom = Math.max(bottom, t.y + this.dyOf(t) + t.s * 1.3 * (t.t.split('\n').length + 1));
    for (const n of this.notes) bottom = Math.max(bottom, n.y + this.dyOf(n) + ICON);
    if (this.imgs.length) bottom = Math.max(bottom, imgsBottom(this));
    if (this.needH) bottom = Math.max(bottom, this.needH);      // other notebooks' margin notes
    // Added writing space ("+ Writing space" at the end of the chapter): ruled lines across the whole page.
    const ts = getComputedStyle(this.text);
    this.textEnd = Math.round(this.text.offsetTop + this.text.offsetHeight - parseFloat(ts.paddingBottom) + 30);
    this.inkBottom = bottom;
    this.drawExtra();
    if (this.extra) bottom = Math.max(bottom, this.textEnd + this.extra);
    this.el.style.minHeight = bottom ? Math.ceil(bottom + 60) + 'px' : '';
    this.h = this.el.offsetHeight;
    for (const l of [this.hlL, this.penL]) { l.setAttribute('height', this.h); l.setAttribute('viewBox', `0 0 ${PAGE_W} ${this.h}`); }
    this.placeAll();
  }
  // Re-measure after new ink; tells the viewer if the page grew.
  fit() { const h = this.h; this.measure(); if (this.h !== h) emit('resized', this); }
  placeAll() {
    for (const s of this.strokes) this.placeStroke(s);
    for (const t of this.texts) placeText(this, t);
    for (const n of this.notes) placeNote(this, n);
    for (const im of this.imgs) placeImg(this, im);
    for (const m of this.el.querySelectorAll('.smark')) m.style.top = ((this.vy[m.dataset.v] ?? 40) - 6 + (+m.dataset.i || 0) * 30) + 'px';
    for (const m of this.el.querySelectorAll('.bm')) m.style.top = ((this.vy[m.dataset.v] ?? 40) - 4) + 'px';
  }

  // Bookmark and ribbon tabs on the page's outer edge, beside their verse.
  renderMarks() {
    this.el.querySelectorAll('.bm, .smark').forEach(e => e.remove());
    for (const m of marksIn(this.b, this.c)) {
      if (m.sermon) { this.el.append(m.el(this)); continue; }
      const d = document.createElement('div');
      d.className = 'bm' + (m.ribbon ? ' ribbon' : '');
      d.dataset.v = m.v || 1;
      d.style.background = m.color;
      d.title = m.label + ' (drag to another verse)'; d._mark = m;
      d.style.top = ((this.vy[m.v || 1] ?? 40) - 4) + 'px';
      this.el.append(d);
    }
  }

  dyOf(o) { return (o.a && this.vy[o.a.v] != null) ? this.vy[o.a.v] - o.a.y : 0; }
  // Anchor an item to the last verse whose number sits at or above y.
  anchorAt(y) {
    let best = null;
    for (const [v, vy] of Object.entries(this.vy)) if (vy <= y && (!best || vy > best.y)) best = { v, y: vy };
    return best || undefined;
  }
  // The verse at a page y (the last verse starting at or above it).
  verseAt(y) { const a = this.anchorAt(y); return a ? +a.v : 1; }
  // Middle of the line of Bible text nearest page y (page units), or null when no line is within a line
  // height. Used to keep the straight highlighter centered on the line. Verse numbers (smaller rects) and
  // line fragments are ignored by keeping only rects close to the block's tallest.
  lineMidAt(y) {
    const top = this.el.getBoundingClientRect().top, k = st.k, lh = this.lineH || 30, rg = document.createRange();
    let best = null, bd = lh;
    for (const blk of this.text.children) {
      const br = blk.getBoundingClientRect(), b0 = (br.top - top) / k, b1 = (br.bottom - top) / k;
      if (y < b0 - lh || y > b1 + lh) continue;
      rg.selectNodeContents(blk);
      const rs = [...rg.getClientRects()].filter(r => r.width > 1), maxH = Math.max(0, ...rs.map(r => r.height));
      for (const r of rs) {
        if (r.height < 0.8 * maxH) continue;
        const mid = ((r.top + r.bottom) / 2 - top) / k;
        if (Math.abs(mid - y) < bd) { bd = Math.abs(mid - y); best = Math.round(mid * 10) / 10; }
      }
    }
    return best;
  }
  // Left and right edges (page units) of each word on the text line whose middle is y (from lineMidAt), for
  // the highlighter's word snap. Verse numbers and footnote marks (sup) aren't words.
  wordEdgesAt(y) {
    const top = this.el.getBoundingClientRect().top, left = this.el.getBoundingClientRect().left, k = st.k, lh = this.lineH || 30;
    const out = [], rg = document.createRange();
    for (const blk of this.text.children) {
      const br = blk.getBoundingClientRect();
      if (y < (br.top - top) / k - lh || y > (br.bottom - top) / k + lh) continue;
      const tw = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.parentElement.closest('sup')) continue;
        for (const m of n.data.matchAll(/[^\s\u2014]+/g)) {
          rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
          for (const r of rg.getClientRects()) {
            if (r.width < 1 || Math.abs(((r.top + r.bottom) / 2 - top) / k - y) > lh * 0.5) continue;
            out.push([Math.round((r.left - left) / k * 10) / 10, Math.round((r.right - left) / k * 10) / 10]);
          }
        }
      }
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  toPage(e) {
    const r = this.el.getBoundingClientRect();
    return [(e.clientX - r.left) / st.k, (e.clientY - r.top) / st.k];
  }

  addStrokeEl(s, live) {
    const el = makePath(s, live);
    (s.t === 'hl' ? this.hlL : this.penL).append(el);
    els.set(s, el);
    this.placeStroke(s);
    return el;
  }
  placeStroke(s) {
    const el = els.get(s), dy = this.dyOf(s), dx = offX(zoneOf(s));
    if (el) (dx || dy) ? el.setAttribute('transform', `translate(${dx} ${f1(dy)})`) : el.removeAttribute('transform');
  }

  verseEl(v) { return this.text.querySelector(`sup[data-v="${v}"]`); }

  changed() { this.dirty = true; emit('dirty', this); }
  // Which verses a stroke covers, as [first, last] (stored as s.vs, used by My Stuff). In the text
  // column this follows reading order (a highlight on the end of v16 doesn't count v17 on the same line);
  // in the margin it's every verse beside the stroke.
  verseSpan(s) {
    const dy = this.dyOf(s), z = s.z || zoneOf(s), lh = this.lineH || 30;
    const vs = Object.keys(this.vy).map(Number);
    if (!vs.length) return null;
    // the last verse whose number comes before (x, y) in reading order
    const at = (x, y) => {
      let best = vs[0];
      for (const v of vs) {
        const vy = this.vy[v], before = vy < y - lh * 0.75 || (vy <= y + 2 && (z !== 't' || this.vx[v] <= x));
        if (before && v > best) best = v;
      }
      return best;
    };
    let lo = Infinity, hi = -Infinity;
    if (z !== 't') { lo = at(0, s.bb[1] + dy + 4); hi = at(0, s.bb[3] + dy - 4); if (hi < lo) hi = lo; }
    else {
      const step = Math.max(3, Math.floor(s.p.length / 3 / 40) * 3);
      for (let i = 0; i < s.p.length; i += step) { const v = at(s.p[i] + offX(z), s.p[i + 1] + dy); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const v = at(s.p[s.p.length - 3] + offX(z), s.p[s.p.length - 2] + dy); lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    return [lo, hi];
  }
  // Every word on the page in reading order: {x, y (center), bot, v (its verse), i (its place in the verse), t}, page units.
  pageWords() {
    const top = this.el.getBoundingClientRect().top, left = this.el.getBoundingClientRect().left, k = st.k;
    const out = [], rg = document.createRange();
    let v = 0, i = 0;
    for (const blk of this.text.children) {
      const tw = document.createTreeWalker(blk, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === 1) { if (n.matches('sup[data-v]')) { v = +n.dataset.v; i = 0; } continue; }
        if (n.parentElement.closest('sup')) continue;
        for (const m of n.data.matchAll(/[^\s\u2014]+/g)) {
          rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
          const r = rg.getClientRects()[0], wi = i++; if (!r || r.width < 1) continue;
          out.push({ x: ((r.left + r.right) / 2 - left) / k, y: ((r.top + r.bottom) / 2 - top) / k, bot: (r.bottom - top) / k, x0: (r.left - left) / k, top: (r.top - top) / k, v, i: wi, t: m[0] });
        }
      }
    }
    return out;
  }
  // The words a highlight (or an underline) on the text covers, as runs of neighboring words:
  // [[v, "words …", firstIndex, lastIndex], …] (index = word's place in its verse; stored as s.q, marked by
  // My Stuff inside the verse). [] = on the text but over no words / not on the text.
  wordsUnder(s, words) {
    if ((s.z || zoneOf(s)) !== 't') return [];
    const dy = this.dyOf(s), dx = offX('t'), lh = this.lineH || 30, P = [];
    for (let i = 0; i < s.p.length; i += 3) P.push([s.p[i] + dx, s.p[i + 1] + dy]);
    if (P.length === 1) P.push(P[0]);
    const bb = s.bb || bbox(s.p), pad = s.t === 'hl' ? s.w / 2 + 2 : lh * 0.35, tol = Math.max(2, hlReach(s));
    const near = (x, y) => { for (let i = 1; i < P.length; i++) if (segDist(x, y, P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]) <= pad) return true; return false; };
    const out = [];
    for (const w of words) {
      const y = s.t === 'hl' ? w.y : w.bot;
      if (w.x < bb[0] + dx - pad || w.x > bb[2] + dx + pad || y < bb[1] + dy - pad || y > bb[3] + dy + pad || !near(w.x, y)) continue;
      if (s.t === 'hl' && s.f && (w.x < bb[0] + dx - tol || w.x > bb[2] + dx + tol)) continue;   // half of the word must be colored
      const last = out[out.length - 1];
      if (last && last[0] === w.v && last[3] === w.i - 1) { last[1] += ' ' + w.t; last[3] = w.i; } else out.push([w.v, w.t, w.i, w.i]);
    }
    return out;
  }
  // Older strokes have no span or words yet: add them once the page is laid out (saved with the next save).
  fillSpans() {
    let n = 0, words = null;
    for (const s of this.strokes) {
      if (!s.vs) { const sp = this.verseSpan(s); if (sp) { s.vs = sp; n++; } }
      if (needsWords(s)) { words ||= this.pageWords(); if (words.length) { s.q = this.wordsUnder(s, words); n++; } }
    }
    if (n) this.dirty = true;
  }

  async save() {
    if (!this.dirty || this.ro) return;
    let words = null;
    for (const s of this.strokes) {
      const sp = this.verseSpan(s); if (sp) s.vs = sp;
      if (needsWords(s)) { words ||= this.pageWords(); if (words.length) s.q = this.wordsUnder(s, words); }
    }
    this.dirty = false;
    const r = (await guarded(this.key, {
      strokes: this.strokes, texts: this.texts.filter(t => t.t.trim()).map(plainText), notes: this.notes.map(plainNote), extra: this.extra,
      imgs: this.imgs.map(({ id, x, y, w, h, z, a, ink }) => ({ id, x, y, w, h, z, a, ...(ink ? { ink } : {}) })),
    })) || {};
    await saveRecord(this.key, r.strokes || [], r.texts || [], r.notes || [], r.extra || 0, r.imgs || []);
  }
  // Ruled writing space below the chapter, and the buttons to add or remove a page of it.
  drawExtra() {
    let sp = this.el.querySelector('.xspace');
    if (this.extra && !sp) { sp = document.createElement('div'); sp.className = 'xspace'; this.el.insertBefore(sp, this.hlL); }
    if (sp) { if (!this.extra) sp.remove(); else Object.assign(sp.style, { top: this.textEnd + 'px', height: this.extra + 'px', backgroundPositionY: -(this.textEnd % 33.6) + 'px' }); }
    if (this.ro || this.print) return;
    let bar = this.el.querySelector('.xadd');
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'xadd';
      // "+ Writing space" opens the amounts; "Trim" removes empty space at the end (never below your writing).
      bar.innerHTML = '<button class="xmore" title="Add lined writing space below this chapter">+ Writing space</button>' +
        XSTEPS.map(([n, l]) => `<button class="xamt" data-n="${n}" hidden>+ ${l}</button>`).join('') +
        '<button class="xless" title="Remove the empty writing space at the end (anything you wrote stays)">Trim empty space</button>';
      bar.querySelector('.xmore').onclick = () => { bar.classList.add('pick'); bar.querySelectorAll('.xamt').forEach(b => b.hidden = false); bar.querySelector('.xmore').hidden = true; };
      bar.querySelectorAll('.xamt').forEach(b => b.onclick = () => {
        this.setExtra(Math.round(this.extra + +b.dataset.n));
        bar.classList.remove('pick'); bar.querySelectorAll('.xamt').forEach(x => x.hidden = true); bar.querySelector('.xmore').hidden = false;
      });
      bar.querySelector('.xless').onclick = () => {
        const used = this.inkBottom > this.textEnd ? Math.ceil((this.inkBottom - this.textEnd + 12) / XLINE) * XLINE : 0;
        this.setExtra(Math.max(0, Math.min(this.extra, Math.round(used))));
      };
      bar.addEventListener('pointerdown', e => e.stopPropagation());   // a tap here isn't ink
      this.el.append(bar);
    }
    bar.style.top = (this.textEnd + this.extra + 8) + 'px';
    bar.querySelector('.xless').hidden = !this.extra || this.inkBottom > this.textEnd + this.extra - XLINE * 2;   // only when 2+ empty lines are left
  }
  setExtra(x) {
    this.extra = x; this.changed(); this.fit();
  }
}
