// Scribble Study Bible: translation key server (Cloudflare Worker, free plan).
// The app asks this Worker for one chapter; the Worker adds the secret API key and fetches it, so the keys
// never appear in the public app. Nothing is stored or cached here (the publishers' rules).
//
//   GET /apibible/<bibleId>/<BOOK.chapter>   -> API.Bible chapter JSON (CSB, NLT, NKJV only: the Starter plan's 3)
//   GET /esv/<BOOK.chapter>                  -> {text: "[1] ... [2] ...", canonical}
//   Add ?notes=1 to any chapter for its footnotes (API.Bible then answers in html, ESV lists them after the text).
//   GET /usage                               -> {month, apibible, apibibleLimit, day, esv, esvLimit}
//   GET /yv/bibles                           -> YouVersion Platform: English Bibles this App Key may use
//   GET /yv/<bibleId>                        -> YouVersion Bible details (copyright line to show)
//   GET /yv/<bibleId>/<BOOK.chapter>         -> YouVersion passage JSON for one chapter (format=html)
//
// Usage counter (optional): bind a KV namespace as USAGE (Settings -> Bindings -> KV namespace). Each
// forwarded request adds one to "apibible:<YYYY-MM>" or "esv:<YYYY-MM-DD>" (UTC), and responses carry
// X-Usage: <used>/<limit> so the app can warn before the shared limit runs out. Only counts are stored,
// never Bible text. Without the binding everything works as before, just without counts.
//
// Secrets (Workers dashboard -> this Worker -> Settings -> Variables and Secrets, type "Secret"):
//   APIBIBLE_KEY   your API.Bible key
//   ESV_KEY        your ESV API token
//   YVP_KEY        your YouVersion Platform App Key (platform.youversion.com -> Apps)
// Deploy: paste this file into the Worker's editor (Edit code) and Deploy. See worker/README.md.

const ORIGINS = ['https://justinsprangers.github.io', 'http://localhost:8820'];
const LIMITS = { apibible: 5000, esv: 5000 };   // API.Bible free plan: per month; ESV: per day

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
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'Access-Control-Expose-Headers': 'X-Usage',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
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
      const url = `https://rest.api.bible/v1/bibles/${parts[1]}/chapters/${chap}?content-type=${notes ? 'html' : 'text'}&include-notes=${notes}&include-titles=false&include-verse-numbers=true`;
      const r = await fetch(url, { headers: { 'api-key': env.APIBIBLE_KEY } });
      const used = await bump(env, ctx, 'apibible');
      return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json', ...(used ? { 'X-Usage': used } : {}) } });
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
