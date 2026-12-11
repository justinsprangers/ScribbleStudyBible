// Scribble Study Bible: translation key server (Cloudflare Worker, free plan).
// The app asks this Worker for one chapter; the Worker adds the secret API key and fetches it, so the keys
// never appear in the public app. Nothing is stored or cached here (the publishers' rules).
//
//   GET /apibible/<bibleId>/<BOOK.chapter>   -> API.Bible chapter JSON (NIV, NASB 1995, CSB only)
//   GET /esv/<BOOK.chapter>                  -> {text: "[1] ... [2] ...", canonical}
//
// Secrets (Workers dashboard -> this Worker -> Settings -> Variables and Secrets, type "Secret"):
//   APIBIBLE_KEY   your API.Bible key
//   ESV_KEY        your ESV API token
// Deploy: paste this file into the Worker's editor (Edit code) and Deploy. See worker/README.md.

const ORIGINS = ['https://justinsprangers.github.io', 'http://localhost:8820'];
const BIBLES = new Set(['78a9f6124f344018-01', 'b8ee27bcd1cae43a-01', 'a556c5305ee15c3f-01']); // NIV, NASB 1995, CSB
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
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
    if (origin && !ORIGINS.includes(origin)) return new Response('Not allowed', { status: 403, headers: cors });

    const parts = new URL(req.url).pathname.split('/').filter(Boolean);
    const chap = parts.at(-1) || '';
    const m = /^([1-3A-Z]{3})\.(\d{1,3})$/.exec(chap);
    if (!m) return new Response('Not found', { status: 404, headers: cors });

    if (parts[0] === 'apibible' && parts.length === 3) {
      if (!BIBLES.has(parts[1])) return new Response('Bible not offered', { status: 404, headers: cors });
      const url = `https://rest.api.bible/v1/bibles/${parts[1]}/chapters/${chap}?content-type=text&include-notes=false&include-titles=false&include-verse-numbers=true`;
      const r = await fetch(url, { headers: { 'api-key': env.APIBIBLE_KEY } });
      return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    if (parts[0] === 'esv' && parts.length === 2) {
      const book = ESV_BOOKS[m[1]];
      if (!book) return new Response('Not found', { status: 404, headers: cors });
      const q = new URLSearchParams({
        q: `${book} ${m[2]}`, 'include-passage-references': 'false', 'include-verse-numbers': 'true', 'include-first-verse-numbers': 'true',
        'include-footnotes': 'false', 'include-headings': 'false', 'include-short-copyright': 'false',
        'include-passage-horizontal-lines': 'false', 'include-heading-horizontal-lines': 'false', 'indent-paragraphs': '0', 'indent-poetry': 'false',
      });
      const r = await fetch('https://api.esv.org/v3/passage/text/?' + q, { headers: { Authorization: 'Token ' + env.ESV_KEY } });
      if (!r.ok) return new Response(`ESV API ${r.status}`, { status: r.status, headers: cors });
      const j = await r.json();
      return Response.json({ text: (j.passages || []).join('\n'), canonical: j.canonical }, { headers: cors });
    }
    return new Response('Not found', { status: 404, headers: cors });
  },
};
