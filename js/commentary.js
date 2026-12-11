// Commentary tab: public-domain commentaries (local texts/comm/ files, or live from bible.helloao.org).
// Each has a short background (who wrote it, from what tradition, how it's regarded) so you know
// what perspective you're reading. The whole chapter's notes are shown; the note covering the
// verse you're on is marked and scrolled to.
import { B, esc, refName } from './core.js';

export const COMMENTARIES = [
  { id: 'matthew-henry', name: 'Matthew Henry', when: '1708–1710', about: `<b>Matthew Henry</b> (1662–1714), English Nonconformist (Presbyterian) minister. Devotional and practical: it explains the text and then draws out lessons for life and prayer, in the Reformed/Puritan tradition. He died after reaching Acts; Romans–Revelation were finished by other ministers from his notes. One of the most widely read commentaries in English, loved by preachers (Whitefield and Spurgeon praised it); valued more for application than for technical scholarship.` },
  { id: 'jamieson-fausset-brown', name: 'Jamieson-Fausset-Brown', when: '1871', about: `<b>Robert Jamieson, A. R. Fausset and David Brown</b>, Scottish and Irish Protestant scholars (Church of Scotland, Church of Ireland, Free Church of Scotland). Concise, verse-by-verse notes on wording, history and meaning, from a conservative evangelical viewpoint. Long regarded as a reliable compact commentary; some historical and textual details are dated.` },
  { id: 'adam-clarke', name: 'Adam Clarke', when: '1810–1826', about: `<b>Adam Clarke</b> (1762–1832), British Methodist preacher and scholar. Very learned for its day (languages, history, science). Wesleyan-Arminian theology (on election, free will and holiness), and some views of his own that most readers don't share (e.g. that the serpent of Genesis 3 was an ape-like animal; he also rejected the "eternal sonship" of Christ while affirming his full deity). Respected, especially in Methodist and Holiness churches.` },
  { id: 'john-gill', name: 'John Gill', when: '1746–1763', about: `<b>John Gill</b> (1697–1771), English Particular (Calvinistic) Baptist pastor. A very long, thorough exposition of the whole Bible, with unusual use of Jewish and rabbinic sources. Strongly Calvinist; often called hyper-Calvinist (a label that's debated). Admired for learning and detail; critics find it heavily systematic and sometimes over-spiritualizing.` },
  { id: 'barnes', name: 'Albert Barnes', when: '1832–1851', about: `<b>Albert Barnes</b> (1798–1870), American (New School) Presbyterian pastor. New Testament notes written for Sunday-school teachers and families: clear, practical, moderately Calvinist. Very widely used in the 1800s and still valued for clarity.` },
  { id: 'john-calvin', name: 'John Calvin', when: '1540–1564', about: `<b>John Calvin</b> (1509–1564), Reformer in Geneva and the leading figure of Reformed theology. Commentaries on most books (not Revelation and some of the Old Testament). Plain, grammatical-historical exegesis that avoids allegory. Respected as an interpreter well beyond Reformed churches, though readers differ with his views on predestination, the sacraments and church order.` },
  { id: 'keil-delitzsch', name: 'Keil & Delitzsch', when: '1861–1875', about: `<b>C. F. Keil and Franz Delitzsch</b>, German Lutheran Old Testament scholars. Old Testament only. Technical and based on the Hebrew, written as a conservative answer to the higher criticism of their time. Still treated as a standard conservative reference on the Old Testament, though dated in places on archaeology and language.` },
  { id: 'tyndale', name: 'Tyndale Open Study Notes', when: '2017', about: `<b>Tyndale House Publishers</b>, released free under CC BY-SA 4.0 (adapted from the study notes of the NLT Study Bible, by a team of evangelical scholars). Modern, concise study-Bible notes that reflect current scholarship, history and archaeology from a broadly evangelical viewpoint. Text © Tyndale House Publishers, CC BY-SA 4.0.` },
  { id: 'pnt', name: "People's New Testament", when: '1891', about: `<b>B. W. Johnson</b> (1833–1894), Restoration Movement (Disciples of Christ / Churches of Christ). Short notes for ordinary readers. Reflects Restoration convictions, e.g. baptism for the forgiveness of sins and New Testament church patterns.` },
  { id: 'family', name: 'Family Bible Notes', when: 'c. 1850', about: `Brief devotional notes on the New Testament for family reading, published by the American Tract Society (usually credited to <b>Justin Edwards</b>, a Congregationalist minister). Simple and evangelical; not a scholarly work.` },
  { id: 'burkitt', name: 'William Burkitt', when: '1700', about: `<b>William Burkitt</b> (1650–1703), Church of England vicar with Puritan sympathies. Expository notes on the New Testament: a paragraph of explanation, then practical observations. Popular in the 1700s; devotional rather than technical.` },
  { id: 'abbott', name: 'Illustrated New Testament (Abbott)', when: '1870s', about: `Popular-level New Testament notes by the <b>Abbott</b> family of American Congregationalist writers (John S. C. Abbott and Jacob Abbott). Short explanations for general readers. Not widely cited today. (Authorship details here are from the SWORD module's description; not verified.)` },
  { id: 'geneva', name: 'Geneva Bible notes', when: '1560/1599', about: `Notes from the <b>Geneva Bible</b>, made by English Protestant exiles in Calvin's Geneva. Strongly Reformed and often sharply anti-Catholic. The Bible of Shakespeare, the Puritans and the Pilgrims; King James disliked its notes, which is partly why the KJV was printed without any. Short and of real historical interest.` },
  { id: 'scofield', name: 'Scofield Reference Notes', when: '1917', about: `<b>C. I. Scofield</b> (1843–1921), American Congregationalist pastor. The notes that spread <b>dispensationalism</b>: a sharp distinction between Israel and the church, a pre-tribulation rapture, and the "gap theory" of Genesis 1. Enormously influential in American fundamentalism and evangelicalism; covenant theologians, Catholics, Orthodox and many others reject its framework. Read it as one school's view.` },
  { id: 'dtn', name: 'Darby translation notes', when: '1871–1890', about: `<b>John Nelson Darby</b> (1800–1882), a founder of the Plymouth Brethren and of dispensationalism. These are the footnotes to his own literal translation: mostly about wording and the Greek/Hebrew, with little theology.` },
  { id: 'tfg', name: 'The Fourfold Gospel', when: '1914', about: `<b>J. W. McGarvey and Philip Y. Pendleton</b>, Restoration Movement scholars. The four Gospels woven into one narrative with comments (plus McGarvey on Acts). Careful and conservative; respected in its tradition.` },
  { id: 'catena', name: 'Catena Aurea (Aquinas)', when: 'c. 1263', about: `<b>Thomas Aquinas</b> (1225–1274), Catholic theologian, gathered quotations from the Church Fathers (Greek and Latin) on each verse of the four Gospels. A window into how the early church read the Gospels; Catholic in outlook, and valued across traditions for its patristic sources. (English translation edited by John Henry Newman, 1841.)` },
  { id: 'lightfoot', name: 'John Lightfoot', when: '1658–1674', about: `<b>John Lightfoot</b> (1602–1675), English Puritan and Hebrew scholar (member of the Westminster Assembly). Lights up the Gospels and a few other books from the Talmud and rabbinic writings. Specialized and pioneering; modern scholars use these sources more cautiously (many are later than the New Testament).` },
  { id: 'luther', name: 'Martin Luther (selections)', when: '1500s', about: `<b>Martin Luther</b> (1483–1546), the German Reformer. Selected passages only, not a full commentary. Vivid and personal, centered on law and gospel and justification by faith alone.` },
];
export const commById = id => COMMENTARIES.find(c => c.id === id) || COMMENTARIES[0];

// Notes for one chapter: from the local book file (texts/comm/<id>/<BOOK>.json, made by
// build_commentary.py and kept out of git because all of them are ~234 MB) when it's there,
// otherwise live from the same free source, one chapter at a time (the service worker keeps a copy
// for offline use). -> {i, v: {verse: text}} or null; throws when offline with nothing saved.
const API = 'https://bible.helloao.org/api/c';
const books = new Map(), chapters = new Map();
function localBook(id, b) {
  const k = id + '.' + b;
  if (!books.has(k)) books.set(k, fetch(`texts/comm/${id}/${B[b].code}.json`).then(r => r.ok ? r.json() : null).catch(() => null));
  return books.get(k);
}
async function onlineChapter(id, b, c) {
  const k = `${id}.${b}.${c}`;
  if (!chapters.has(k)) chapters.set(k, fetch(`${API}/${id}/${B[b].code}/${c + 1}.json`).then(async r => {
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(r.status);
    const d = (await r.json()).chapter, v = {};
    for (const x of d.content || []) if (x.type === 'verse') {
      const t = (x.content || []).map(p => typeof p === 'string' ? p : p.text || '').join('').trim();
      if (t) v[x.number] = t;
    }
    const i = (d.introduction || '').trim();
    return Object.keys(v).length || i ? { v, ...(i ? { i } : {}) } : null;
  }).catch(e => { chapters.delete(k); throw e; }));
  return chapters.get(k);
}
async function commChapter(id, b, c) {
  const book = await localBook(id, b);
  return book ? book[c] || null : onlineChapter(id, b, c);
}
const paras = t => esc(t).split(/\n\s*\n/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');

export async function renderCommentary(el, f, id, on) {
  const cm = commById(id);
  const pick = `<select id="commPick">${COMMENTARIES.map(c => `<option value="${c.id}"${c.id === cm.id ? ' selected' : ''}>${esc(c.name)} (${c.when})</option>`).join('')}</select>`;
  el.innerHTML = `<div class="commhead">${pick}</div><details class="cabout"><summary>About this commentary</summary>${cm.about}</details><div class="cbody"><p class="fine">Loading…</p></div>`;
  el.querySelector('#commPick').onchange = e => on.pick(e.target.value);
  const body = el.querySelector('.cbody');
  let ch;
  try { ch = await commChapter(cm.id, f.b, f.c); }
  catch (e) { body.innerHTML = `<p class="fine">Couldn't load ${esc(cm.name)} for ${refName(f.b, f.c)}. You may be offline: on this device it loads online the first time you open each chapter, then works offline.</p>`; return; }
  if (!ch) { body.innerHTML = `<p class="fine">${esc(cm.name)} has no notes on ${refName(f.b, f.c)}.</p>`; return; }
  const keys = Object.keys(ch.v).map(Number).sort((a, b) => a - b);
  body.innerHTML = (ch.i ? `<details class="cintro"${keys.length ? '' : ' open'}><summary>Introduction to ${refName(f.b, f.c)}</summary>${paras(ch.i)}</details>` : '') +
    keys.map((v, i) => {
      const end = i + 1 < keys.length ? keys[i + 1] - 1 : null;
      const label = end && end > v ? `${v}–${end}` : (end == null && i > 0 ? `${v}ff.` : `${v}`);
      return `<div class="cnote" data-v="${v}" data-end="${end ?? 999}"><button class="cref" data-v="${v}">${refName(f.b, f.c)}:${label}</button>${paras(ch.v[v])}</div>`;
    }).join('');
  body.querySelectorAll('.cref').forEach(b => b.onclick = () => on.go(f.b, f.c, +b.dataset.v));
}
// Mark (and scroll to) the note that covers verse v.
export function commFocus(el, v, scroll) {
  let hit = null;
  for (const n of el.querySelectorAll('.cnote')) {
    const on = +n.dataset.v <= v && v <= +n.dataset.end;
    n.classList.toggle('here', on);
    if (on && !hit) hit = n;
  }
  if (hit && scroll) el.scrollTop = hit.offsetTop - el.offsetTop - 8;
}
