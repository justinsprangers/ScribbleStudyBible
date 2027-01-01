// Copy or share verses, like Olive Tree's verse menu: Study panel → Copy (or long-press a verse number).
// Pick the translation, the first and last verse, see a preview, then Copy (clipboard) or Share… (phone's share sheet).
// The preview is editable: trim it for part of a verse, and Copy/Share send the box as it is.
// Live translations (NIV etc.) are fetched for the preview the same way the Parallel tab does; nothing is kept.
import { $, B, esc, show, toast, refName } from './core.js';
import { translations, shownTranslations, chapterVerses, langOf } from './translations.js';

let at = null;                               // {b, c, v}
const pref = (k, d) => localStorage.getItem('ib.copy' + k) ?? d;
const lastV = (b, c) => { let n = 0; for (const [, h] of B[b].ch[c]) for (const m of String(h).matchAll(/data-v="(\d+)"/g)) n = Math.max(n, +m[1]); return n; };
const plain = html => { const d = document.createElement('div'); d.innerHTML = html; d.querySelectorAll('sup, .fn, .note').forEach(x => x.remove()); return d.textContent.replace(/\s+/g, ' ').trim(); };

// English Bibles only (no Greek/Hebrew); your Parallel picks first.
function choices() {
  const picked = (() => { try { return JSON.parse(localStorage.getItem('ib.trs')) || []; } catch (e) { return []; } })();
  const all = shownTranslations().filter(t => langOf(t.id, at.b) === 'en');
  return [...all.filter(t => picked.includes(t.id)), ...all.filter(t => !picked.includes(t.id))];
}

export function openCopy(f) {
  at = { ...f, v: f.v || 1 };
  const trs = choices();
  const tr = trs.some(t => t.id === pref('Tr')) ? pref('Tr') : (trs.find(t => t.id === 'niv') || trs[0]).id;
  const max = lastV(at.b, at.c);
  $('#cpTr').innerHTML = trs.map(t => `<option value="${t.id}"${t.id === tr ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  $('#cpStart').innerHTML = opts(1, max, at.v);
  $('#cpRef').textContent = refName(at.b, at.c) + ':';
  fillTo(at.v);
  $('#cpNums').checked = pref('Nums', '0') === '1';
  $('#cpShare').hidden = !navigator.share;
  show('copyDlg');
  preview();
}

// Verse choices: the last verse can't come before the first.
const opts = (lo, hi, sel) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(v => `<option value="${v}"${v === sel ? ' selected' : ''}>${v}</option>`).join('');
function fillTo(keep) { const max = lastV(at.b, at.c); $('#cpTo').innerHTML = opts(at.v, max, Math.max(keep, at.v)); }

let text = '', seq = 0;
async function preview() {
  const id = $('#cpTr').value, to = +$('#cpTo').value, nums = $('#cpNums').checked, n = ++seq;
  const name = (translations().find(t => t.id === id) || {}).name || id;
  $('#cpText').value = 'Loading…'; $('#cpText').readOnly = true; text = '';
  try {
    const { verses } = await chapterVerses(id, at.b, at.c);
    if (n !== seq) return;
    const parts = [];
    for (let v = at.v; v <= to; v++) if (verses[v]) parts.push((nums && to > at.v ? v + ' ' : '') + plain(verses[v]));
    if (!parts.length) throw new Error(`The ${name} has no text for this verse.`);
    const ref = `${refName(at.b, at.c)}:${at.v}${to > at.v ? '-' + to : ''}`;
    text = `${parts.join(' ')}\n${ref} (${name})`;
    $('#cpText').value = text; $('#cpText').readOnly = false;
  } catch (e) { if (n === seq) $('#cpText').value = e.message || "Couldn't load that translation."; }
}

$('#cpTr').onchange = () => { localStorage.setItem('ib.copyTr', $('#cpTr').value); preview(); };
$('#cpTo').onchange = preview;
$('#cpStart').onchange = () => { at.v = +$('#cpStart').value; fillTo(+$('#cpTo').value); preview(); };
$('#cpNums').onchange = () => { localStorage.setItem('ib.copyNums', $('#cpNums').checked ? '1' : '0'); preview(); };
const boxText = () => text && $('#cpText').value.trim();
$('#cpCopy').onclick = async () => {
  const text = boxText(); if (!text) return;
  try { await navigator.clipboard.writeText(text); }
  catch (e) {                                 // older browsers / no permission: select-and-copy fallback
    const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  show('copyDlg', false); toast('Copied');
};
$('#cpShare').onclick = async () => {
  const text = boxText(); if (!text) return;
  try { await navigator.share({ text }); show('copyDlg', false); } catch (e) { /* cancelled */ }
};
