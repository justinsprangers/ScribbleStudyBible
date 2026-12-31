// Footnotes in the text the online Bibles send (apibible.js uses these; test.html checks them). Every parser returns
// { verses: {v: text}, notes: {v: [html]} }. The verse text must come out the same with or without notes in the
// source, or handwriting would no longer line up with it.
const esc = s => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const tidy = s => s.replace(/\s+/g, ' ').replace(/ (<\/(?:span|i)>)/g, '$1 ').trim();
const put = (notes, v, h) => { if (h) (notes[v || 1] ||= []).push(h); };      // a note on a psalm's title goes with verse 1

// One note element (USFM classes) -> html with only <i>. fr = its own "3:16" label (dropped); fq/fqa/fk/it = quoted words.
// A note that only lists references (the CSB sends its cross-references as footnotes) gives '': Scribble has its own.
export function noteHtml(el) {
  if (el.querySelector('.xt')) {
    const c = el.cloneNode(true); c.querySelectorAll('.xt, .fr, .xo').forEach(x => x.remove());
    if (!/[a-z]/i.test(c.textContent)) return '';
  }
  const walk = n => [...n.childNodes].map(x => {
    if (x.nodeType === 3) return esc(x.textContent);
    if (x.nodeType !== 1) return '';
    const cl = x.classList;
    if (cl.contains('fr') || cl.contains('xo')) return '';
    return ['fq', 'fqa', 'fk', 'it', 'tl'].some(k => cl.contains(k)) || /^(I|EM)$/.test(x.tagName) ? `<i>${walk(x)}</i>` : walk(x);
  }).join('');
  return tidy(walk(el)).replace(/<i>\s*<\/i>/g, '');
}
const isNote = cl => cl.contains('f') || cl.contains('fe') || cl.contains('ef');
const isRef = cl => cl.contains('x') || cl.contains('ex') || cl.contains('rq');   // cross-references: Scribble has its own

// YouVersion: <span class="yv-v" v="N"> starts verse N, .yv-vlbl is its number, .wj words of Jesus, .it supplied
// words, .nd/.sc small caps (LORD), .d a psalm title (dropped). Only wj/it/sc stay as markup.
export function parseYv(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), verses = {}, notes = {};
  let v = 0;
  const add = s => { if (v) verses[v] = (verses[v] || '') + s; };
  const walk = node => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { add(esc(n.textContent).replace(/&quot;/g, '"')); continue; }
      if (n.nodeType !== 1) continue;
      const cl = n.classList, cls = n.getAttribute('class') || '';
      if (cls === 'yv-v') { v = +n.getAttribute('v') || v; continue; }
      if (isNote(cl)) { put(notes, v, noteHtml(n)); continue; }
      if (cls === 'd') { n.querySelectorAll('.f, .fe').forEach(x => put(notes, v, noteHtml(x))); continue; }
      if (isRef(cl) || cl.contains('yv-vlbl') || cl.contains('yv-n') || cl.contains('note')) continue;
      if (n.tagName === 'DIV') { add(' '); walk(n); add(' '); continue; }
      const wrap = cls === 'wj' ? ['<span class="wj">', '</span>'] : cls === 'it' ? ['<i>', '</i>'] : cls === 'nd' || cls === 'sc' ? ['<span class="sc">', '</span>'] : null;
      if (wrap) { add(wrap[0]); walk(n); add(wrap[1]); } else walk(n);
    }
  };
  walk(doc.body);
  for (const k of Object.keys(verses)) verses[k] = tidy(verses[k]);
  return { verses, notes };
}

// API.Bible: plain text with [3] before each verse, or (when notes were asked for) html with
// <span class="v" data-number="3"> and <span class="f"> notes. Verses come back as plain text either way (LORD in capitals, as the plain text has it).
const numbered = text => { const verses = {}, parts = text.split(/\[(\d+)\]/); for (let i = 1; i < parts.length; i += 2) verses[+parts[i]] = parts[i + 1].replace(/\s+/g, ' ').trim(); return verses; };
export function parseApi(content) {
  if (!/<span[^>]*class="v"/.test(content)) return { verses: numbered(content), notes: {} };
  const doc = new DOMParser().parseFromString(content, 'text/html'), verses = {}, notes = {};
  let v = 0;
  const add = s => { if (v) verses[v] = (verses[v] || '') + s; };
  const walk = (node, caps) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { add(caps ? n.textContent.toUpperCase() : n.textContent); continue; }
      if (n.nodeType !== 1) continue;
      const cl = n.classList;
      if (cl.contains('v')) { v = parseInt(n.dataset.number || n.textContent, 10) || v; continue; }
      if (isNote(cl)) { put(notes, v, noteHtml(n)); continue; }
      if (isRef(cl) || (cl.contains('sup') && /^[\s,]*$/.test(n.textContent))) continue;      // the comma between two note marks
      const block = /^(P|DIV|TR|TD|TH|LI|BR)$/.test(n.tagName);
      if (block) add(' '); walk(n, caps || cl.contains('nd') || cl.contains('sc')); if (block) add(' ');
    }
  };
  walk(doc.body);
  for (const k of Object.keys(verses)) verses[k] = verses[k].replace(/\s+/g, ' ').replace(/ \)/g, ')').trim();   // a note before ")" leaves a space
  return { verses, notes };
}

// ESV: plain text, [3] before each verse; notes are called out as (1) and listed after a "Footnotes" line.
export function parseEsv(text) {
  const [body, ...rest] = (text || '').split(/\n\s*Footnotes\s*\n/), notes = {}, list = {};
  if (!rest.length) return { verses: numbered(body), notes };
  for (const m of rest.join('\n').matchAll(/\((\d+)\)\s+(?:\d+:\d+(?:[-–]\d+)?\s+)?([\s\S]*?)(?=\n\s*\(\d+\)\s|$)/g)) list[m[1]] = tidy(esc(m[2])).replace(/\*([^*]+)\*/g, '<i>$1</i>');
  const verses = numbered(body);
  for (const v of Object.keys(verses)) verses[v] = verses[v].replace(/\s?\((\d+)\)/g, (m, n) => { if (!list[n]) return m; put(notes, v, list[n]); return ''; }).trim();
  return { verses, notes };
}
