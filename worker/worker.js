// Scribble Study Bible: translation key server (Cloudflare Worker, free plan).
// The app asks this Worker for one chapter; the Worker adds the secret API key and fetches it, so the keys
// never appear in the public app.
//
// Shared cache: API.Bible allows cached text that is refreshed at least every 30 days, so each CSB/NLT/NKJV chapter
// is kept in KV for 29 days and everyone reads that copy. All three Bibles are 3 x 1,189 = 3,567 chapters, so
// the 5,000 requests a month last however many people use the app. The reply is passed on unchanged, with its
// FUMS token, so the app still reports every view. ESV (500 verses at most) and YouVersion text is never kept.
//
//   GET /apibible/<bibleId>/<BOOK.chapter>   -> API.Bible chapter JSON (CSB, NLT, NKJV only: the Starter plan's 3)
//   GET /esv/<BOOK.chapter>                  -> {text: "[1] ... [2] ...", canonical}
//   Add ?notes=1 to any chapter for its footnotes (API.Bible then answers in html, ESV lists them after the text).
//   GET /usage                               -> {month, apibible, apibibleLimit, day, esv, esvLimit}
//   POST /feedback  {text, contact, info}    -> keeps a message from the app's Send feedback (needs the KV binding)
//   GET /yv/bibles                           -> YouVersion Platform: English Bibles this App Key may use
//   GET /yv/<bibleId>                        -> YouVersion Bible details (copyright line to show)
//   GET /yv/<bibleId>/<BOOK.chapter>         -> YouVersion passage JSON for one chapter (format=html)
//
// Usage counter (optional): bind a KV namespace as USAGE (Settings -> Bindings -> KV namespace). Each
// forwarded request adds one to "apibible:<YYYY-MM>" or "esv:<YYYY-MM-DD>" (UTC), and responses carry
// X-Usage: <used>/<limit> so the app can warn before the shared limit runs out. The same namespace holds the
// shared cache (ch:...) and feedback (feedback:<time>, kept a year). Without the binding chapters still work,
// just without counts, cache or feedback.
//
// Secrets (Workers dashboard -> this Worker -> Settings -> Variables and Secrets, type "Secret"):
//   APIBIBLE_KEY   your API.Bible key
//   ESV_KEY        your ESV API token
//   YVP_KEY        your YouVersion Platform App Key (platform.youversion.com -> Apps)
// Deploy: paste this file into the Worker's editor (Edit code) and Deploy. See worker/README.md.

const ORIGINS = ['https://justinsprangers.github.io', 'http://localhost:8820'];
const LIMITS = { apibible: 5000, esv: 5000 };   // API.Bible free plan: per month; ESV: per day

const KEEP = 29 * 24 * 60 * 60;                  // seconds a cached API.Bible chapter is kept (their limit: 30 days)
const FEEDBACK_A_DAY = 100;                       // more than this in a day is spam

// Feedback from the app: only what the person typed plus the app version and kind of device. No address is kept.
async function feedback(req, env, headers) {
  const no = (status, error) => Response.json({ ok: false, error }, { status, headers });
  if (!env.USAGE) return no(503, 'not set up');
  if (+req.headers.get('Content-Length') > 20000) return no(413, 'too long');
  let j;
  try { j = JSON.parse((await req.text()).slice(0, 20000)); } catch (e) { return no(400, 'bad request'); }
  const cut = (v, n) => String(v ?? '').slice(0, n).trim(), text = cut(j && j.text, 4000);
  if (!text) return no(400, 'empty');
  try {
    const now = new Date().toISOString(), day = 'feedbackcount:' + now.slice(0, 10), n = +(await env.USAGE.get(day)) || 0;
    if (n >= FEEDBACK_A_DAY) return no(429, 'too many today');
    await env.USAGE.put(`feedback:${now}-${crypto.randomUUID().slice(0, 4)}`,
      [text, '', 'Contact: ' + (cut(j.contact, 200) || '(none)'), cut(j.info, 400)].join('\n'), { expirationTtl: 60 * 60 * 24 * 365 });
    await env.USAGE.put(day, String(n + 1), { expirationTtl: 60 * 60 * 48 }).catch(() => {});   // saved already: a failed count is fine
    return Response.json({ ok: true }, { headers });
  } catch (e) { return no(503, 'could not save'); }
}

// Add one to this period's count (approximate: KV isn't atomic, fine for a warning). Never blocks or breaks a request.
async function bump(env, ctx, kind) {
  if (!env.USAGE) return null;
  const now = new Date().toISOString(), key = kind === 'esv' ? 'esv:' + now.slice(0, 10) : 'apibible:' + now.slice(0, 7);
  try {
    const n = (parseInt(await env.USAGE.get(key), 10) || 0) + 1;
    ctx.waitUntil(env.USAGE.put(key, String(n), { expirationTtl: 60 * 60 * 24 * 70 }).catch(() => {}));
    return `${n}/${LIMITS[kind]}`;
  } catch (e) { return null; }
}
const BIBLES = new Set(['a556c5305ee15c3f-01', 'd6e14a625393b4da-01', '63097d2a0a2f7db3-01']); // CSB, NLT, NKJV (NIV/NASB come from YouVersion)
const ESV_BOOKS = {
  GEN: 'Genesis', EXO: 'Exodus', LEV: 'Leviticus', NUM: 'Numbers', DEU: 'Deuteronomy', JOS: 'Joshua', JDG: 'Judges', RUT: 'Ruth',
  '1SA': '1 Samuel', '2SA': '2 Samuel', '1KI': '1 Kings', '2KI': '2 Kings', '1CH': '1 Chronicles', '2CH': '2 Chronicles', EZR: 'Ezra',
  NEH: 'Nehemiah', EST: 'Esther', JOB: 'Job', PSA: 'Psalm', PRO: 'Proverbs', ECC: 'Ecclesiastes', SNG: 'Song of Solomon', ISA: 'Isaiah',
  JER: 'Jeremiah', LAM: 'Lamentations', EZK: 'Ezekiel', DAN: 'Daniel', HOS: 'Hosea', JOL: 'Joel', AMO: 'Amos', OBA: 'Obadiah',
  JON: 'Jonah', MIC: 'Micah', NAM: 'Nahum', HAB: 'Habakkuk', ZEP: 'Zephaniah', HAG: 'Haggai', ZEC: 'Zechariah', MAL: 'Malachi',
  MAT: 'Matthew', MRK: 'Mark', LUK: 'Luke', JHN: 'John', ACT: 'Acts', ROM: 'Romans', '1CO': '1 Corinthians', '2CO': '2 Corinthians',
  GAL: 'Galatians', EPH: 'Ephesians', PHP: 'Philippians', COL: 'Colossians', '1TH': '1 Thessalonians', '2TH': '2 Thessalonians',
  '1TI': '1 Timothy', '2TI': '2 Timothy', TIT: 'Titus', PHM: 'Philemon', HEB: 'Hebrews', JAS: 'James', '1PE': '1 Peter', '2PE': '2 Peter',
  '1JN': '1 John', '2JN': '2 John', '3JN': '3 John', JUD: 'Jude', REV: 'Revelation',
};

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'Access-Control-Expose-Headers': 'X-Usage',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method === 'POST' && new URL(req.url).pathname === '/feedback')
      return ORIGINS.includes(origin) ? feedback(req, env, cors) : new Response('Not allowed', { status: 403, headers: cors });
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
    if (origin && !ORIGINS.includes(origin)) return new Response('Not allowed', { status: 403, headers: cors });

    const notes = new URL(req.url).searchParams.get('notes') === '1';   // the translation's footnotes too
    const parts = new URL(req.url).pathname.split('/').filter(Boolean);
    if (parts[0] === 'usage' && parts.length === 1) {
      if (!env.USAGE) return Response.json({ counting: false }, { headers: cors });
      const now = new Date().toISOString(), month = now.slice(0, 7), day = now.slice(0, 10);
      const [a, e] = await Promise.all([env.USAGE.get('apibible:' + month), env.USAGE.get('esv:' + day)]);
      return Response.json({ counting: true, month, apibible: +a || 0, apibibleLimit: LIMITS.apibible, day, esv: +e || 0, esvLimit: LIMITS.esv }, { headers: cors });
    }
    // YouVersion Platform (free, non-commercial; text is for display only, never stored here).
    if (parts[0] === 'yv' && env.YVP_KEY) {
      const yv = path => fetch('https://api.youversion.com/v1' + path, { headers: { 'X-YVP-App-Key': env.YVP_KEY, Accept: 'application/json' } });
      const pass = r => new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
      if (parts.length === 2 && parts[1] === 'bibles') return pass(await yv('/bibles?language_ranges[]=en&page_size=99'));
      if (parts.length === 2 && /^\d{1,6}$/.test(parts[1])) return pass(await yv(`/bibles/${parts[1]}`));
      if (parts.length === 3 && /^\d{1,6}$/.test(parts[1]) && /^[1-3A-Z]{3}\.\d{1,3}$/.test(parts[2]))
        return pass(await yv(`/bibles/${parts[1]}/passages/${parts[2]}?format=html${notes ? '&include_notes=true' : ''}`));
      return new Response('Not found', { status: 404, headers: cors });
    }
    const chap = parts.at(-1) || '';
    const m = /^([1-3A-Z]{3})\.(\d{1,3})$/.exec(chap);
    if (!m) return new Response('Not found', { status: 404, headers: cors });

    if (parts[0] === 'apibible' && parts.length === 3) {
      if (!BIBLES.has(parts[1])) return new Response('Bible not offered', { status: 404, headers: cors });
      const json = { ...cors, 'Content-Type': 'application/json' }, key = `ch:${parts[1]}:${chap}`, cache = notes && env.USAGE;
      const hit = cache ? await env.USAGE.get(key).catch(() => null) : null;
      if (hit) return new Response(hit, { headers: { ...json, 'X-Cache': 'hit' } });      // costs no API.Bible request
      const url = `https://rest.api.bible/v1/bibles/${parts[1]}/chapters/${chap}?content-type=${notes ? 'html' : 'text'}&include-notes=${notes}&include-titles=false&include-verse-numbers=true`;
      const r = await fetch(url, { headers: { 'api-key': env.APIBIBLE_KEY } });
      const used = await bump(env, ctx, 'apibible');
      const body = await r.text();
      if (cache && r.ok) {
        let good = false;
        try { good = !!JSON.parse(body).data.content; } catch (e) {}                       // never keep an error or an empty chapter
        if (good) ctx.waitUntil(env.USAGE.put(key, body, { expirationTtl: KEEP }).catch(() => {}));
      }
      return new Response(body, { status: r.status, headers: { ...json, ...(used ? { 'X-Usage': used } : {}) } });
    }
    if (parts[0] === 'esv' && parts.length === 2) {
      const book = ESV_BOOKS[m[1]];
      if (!book) return new Response('Not found', { status: 404, headers: cors });
      const q = new URLSearchParams({
        q: `${book} ${m[2]}`, 'include-passage-references': 'false', 'include-verse-numbers': 'true', 'include-first-verse-numbers': 'true',
        'include-footnotes': String(notes), 'include-footnote-body': String(notes), 'include-headings': 'false', 'include-short-copyright': 'false',
        'include-passage-horizontal-lines': 'false', 'include-heading-horizontal-lines': 'false', 'indent-paragraphs': '0', 'indent-poetry': 'false',
      });
      const r = await fetch('https://api.esv.org/v3/passage/text/?' + q, { headers: { Authorization: 'Token ' + env.ESV_KEY } });
      const used = await bump(env, ctx, 'esv'), uh = used ? { 'X-Usage': used } : {};
      if (!r.ok) return new Response(`ESV API ${r.status}`, { status: r.status, headers: { ...cors, ...uh } });
      const j = await r.json();
      return Response.json({ text: (j.passages || []).join('\n'), canonical: j.canonical }, { headers: { ...cors, ...uh } });
    }
    return new Response('Not found', { status: 404, headers: cors });
  },
};
