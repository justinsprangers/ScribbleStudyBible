// Scribble Study Bible: translation key server (Cloudflare Worker, free plan).
// The app asks this Worker for one chapter; the Worker adds the secret API key and fetches it, so the keys
// never appear in the public app.
//
// Hourly refresh: with a Cron Trigger (0 * * * *) it keeps all three Bibles saved, a few chapters an hour (refresh()).
//
// Shared cache: API.Bible allows cached text that is refreshed at least every 30 days, so NIV/CSB/NKJV chapters are
// kept in KV for up to 29 days and everyone reads that copy. All three Bibles are 3 x 1,189 = 3,567 chapters, so
// the 5,000 requests a month last however many people use the app. Replies are passed on unchanged, with their
// FUMS token, so the app still reports every view. ESV (500 verses at most) and YouVersion text is never kept.
// X-Fetched is when API.Bible sent the text: a device's offline copy counts its 30 days from then, not from
// when it was downloaded from here.
//
//   GET /apibible/<bibleId>/<BOOK.chapter>   -> API.Bible chapter JSON (NIV, CSB, NKJV only: the Starter plan's 3)
//   GET /pack/<bibleId>/<BOOK>.<n>          -> chapters 10n+1 to 10n+10 for offline downloads: the API.Bible replies
//                                               joined by \x1e (JSON never contains it)
//   GET /esv/<BOOK.chapter>                  -> {text: "[1] ... [2] ...", canonical}
//   Add ?notes=1 to any chapter for its footnotes (API.Bible then answers in html, ESV lists them after the text).
//   GET /usage                               -> {month, apibible, apibibleLimit, day, esv, esvLimit, offline, staleBefore, copies}
//   POST /feedback  {text, contact, info}    -> keeps a message from the app's Send feedback (needs the KV binding)
//   GET /yv/bibles                           -> YouVersion Platform: English Bibles this App Key may use
//   GET /yv/<bibleId>                        -> YouVersion Bible details (copyright line to show)
//   GET /yv/<bibleId>/<BOOK.chapter>         -> YouVersion passage JSON for one chapter (format=html)
//
// Usage counter (optional): bind a KV namespace as USAGE (Settings -> Bindings -> KV namespace). Each
// forwarded request adds one to "apibible:<YYYY-MM>" or "esv:<YYYY-MM-DD>" (UTC), and responses carry
// X-Usage: <used>/<limit> so the app can warn before the shared limit runs out. The same namespace holds the
// shared cache (ch:... and pk:...) and feedback (feedback:<time>, kept a year). Without the binding chapters still work,
// just without counts, cache or feedback.
//
// Secrets (Workers dashboard -> this Worker -> Settings -> Variables and Secrets, type "Secret"):
//   APIBIBLE_KEY   your API.Bible key
//   ESV_KEY        your ESV API token
//   YVP_KEY        your YouVersion Platform App Key (platform.youversion.com -> Apps)
// Deploy: paste this file into the Worker's editor (Edit code) and Deploy. See worker/README.md.

const ORIGINS = ['https://justinsprangers.github.io', 'http://localhost:8820'];
const LIMITS = { apibible: 5000, esv: 5000 };   // API.Bible free plan: per month; ESV: per day

const DAY = 24 * 60 * 60;
const KEEP = 29 * DAY;                            // seconds a cached API.Bible chapter is kept (their limit: 30 days)
// The hourly refresh (scheduled, needs a Cron Trigger) replaces the oldest saved chapters, at most this many in any 24 hours: all
// 3,567 about every 25 days, 4,000 to 4,500 requests a month (never past RESERVE). So reading and downloading hardly ever need API.Bible.
const A_DAY = 152;
// A download gets text fetched at most this long ago (good for 5 more days offline). Only used if the refresh falls behind;
// shorter would fetch chapters before their turn and run past the month's limit.
const FRESH = 25 * DAY * 1000;
const PACK = 10;
const RESERVE = 4500;                             // past this many requests in a month, no new downloads: the rest is for reading
// If API.Bible or a publisher asks for a correction or removal: set this to now (Date.parse('2027-02-01T12:00Z')) to refetch
// everything older, here and on every device; or take the Bible out of BIBLES to remove it from both. Then Deploy.
const STALE_BEFORE = 0;
const CHAPTERS = { GEN: 50, EXO: 40, LEV: 27, NUM: 36, DEU: 34, JOS: 24, JDG: 21, RUT: 4, '1SA': 31, '2SA': 24, '1KI': 22, '2KI': 25, '1CH': 29, '2CH': 36, EZR: 10, NEH: 13, EST: 10, JOB: 42, PSA: 150, PRO: 31, ECC: 12, SNG: 8, ISA: 66, JER: 52, LAM: 5, EZK: 48, DAN: 12, HOS: 14, JOL: 3, AMO: 9, OBA: 1, JON: 4, MIC: 7, NAM: 3, HAB: 3, ZEP: 3, HAG: 2, ZEC: 14, MAL: 4, MAT: 28, MRK: 16, LUK: 24, JHN: 21, ACT: 28, ROM: 16, '1CO': 16, '2CO': 13, GAL: 6, EPH: 6, PHP: 4, COL: 4, '1TH': 5, '2TH': 3, '1TI': 6, '2TI': 4, TIT: 3, PHM: 1, HEB: 13, JAS: 5, '1PE': 5, '2PE': 3, '1JN': 5, '2JN': 1, '3JN': 1, JUD: 1, REV: 22 };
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
const BIBLES = new Set(['78a9f6124f344018-01', 'a556c5305ee15c3f-01', '63097d2a0a2f7db3-01']); // NIV, CSB, NKJV: the plan's three (the NIV took the NLT's place 2027-01-01)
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

// A cached text and when API.Bible sent it, or null. Anything without a date, or older than allowed, is not used.
async function cached(env, key) {
  const { value, metadata } = await env.USAGE.getWithMetadata(key).catch(() => ({})), t = metadata && metadata.t;
  return value && t > STALE_BEFORE && Date.now() - t < KEEP * 1000 ? { value, t, spent: metadata.spent } : null;
}
const keep = (env, key, value, t, spent) => env.USAGE.put(key, value, { expirationTtl: KEEP, metadata: { t, ...(spent ? { spent } : {}) } });
const monthStart = () => Date.parse(new Date().toISOString().slice(0, 7) + '-01T00:00Z');
// What a ten-chapter part has cost this month, with this fetch: one replaced within the month was paid for twice.
const spentOn = (size, old) => size + (old && old.t >= monthStart() ? old.spent || size : 0);
const apiBible = (env, id, chap, notes) => fetch(`https://rest.api.bible/v1/bibles/${id}/chapters/${chap}?content-type=${notes ? 'html' : 'text'}&include-notes=${notes}&include-titles=false&include-verse-numbers=true`, { headers: { 'api-key': env.APIBIBLE_KEY } });
const whole = body => { try { return !!JSON.parse(body).data.content; } catch (e) { return false; } };   // never keep an error or an empty chapter

const packSize = (book, n) => Math.max(0, Math.min(PACK, (CHAPTERS[book] || 0) - n * PACK));
// API.Bible requests this month: chapters read (bump) plus downloads. Downloads come too fast for bump (KV can answer
// with a number up to a minute old, so counts overwrite each other); they are added up from the saved packs instead.
async function monthUsed(env, saved) {
  const month = new Date().toISOString().slice(0, 7), since = monthStart();
  const used = +(await env.USAGE.get('apibible:' + month)) || 0;
  return (saved || await savedPacks(env)).reduce((a, p) => a + (p.t >= since ? p.spent : 0), used);
}
// Every saved ten-chapter part: [{id, book, n, size, t}]. One KV list (the free plan allows 1,000 a day).
async function savedPacks(env) {
  const out = []; let cursor;
  do {
    const l = await env.USAGE.list({ prefix: 'pk:', cursor });
    for (const k of l.keys) { const [, id, part] = k.name.split(':'), [book, n] = part.split('.'), size = packSize(book, +n); if (k.metadata) out.push({ id, book, n: +n, size, t: k.metadata.t, spent: k.metadata.spent || size }); }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return out;
}
// Ten chapters from API.Bible, saved. -> {value, t} or {status} (the first bad answer).
async function fetchPack(env, id, book, n) {
  const first = n * PACK + 1, t = Date.now();
  try {
    const got = await Promise.all(Array.from({ length: packSize(book, n) }, (_, i) => apiBible(env, id, `${book}.${first + i}`, true).then(async r => ({ status: r.status, body: await r.text() }))));
    const bad = got.find(g => g.status !== 200 || !whole(g.body));
    return bad ? { status: bad.status === 200 ? 502 : bad.status } : { value: got.map(g => g.body).join('\x1e'), t };
  } catch (e) { return { status: 502 }; }
}

// Once an hour: fetch the part that is missing, or has waited longest. One part per run (the free plan allows 50 requests
// and little computing time a run). Each part is marked before it's fetched and unmarked once saved, so one that fails, or a run
// that is cut off, waits a day (three if there's no copy of it at all) and can't block the others or use up requests by trying every hour.
async function refresh(env) {
  if (!env.USAGE) return 'no KV binding';
  const saved = await savedPacks(env), now = Date.now(), used = await monthUsed(env, saved);
  const at = new Map(saved.map(p => [`${p.id}:${p.book}.${p.n}`, p])), parts = [];
  const skip = new Map((await env.USAGE.list({ prefix: 'skip:' })).keys.map(k => [k.name.slice(5), (k.metadata || {}).t || 0]));
  for (const id of BIBLES) for (const [book, chapters] of Object.entries(CHAPTERS)) for (let n = 0; n * PACK < chapters; n++) {
    const key = `${id}:${book}.${n}`, old = at.get(key), t = old ? old.t : 0;
    if (!skip.has(key)) parts.push({ key, id, book, n, size: packSize(book, n), old, t: t > STALE_BEFORE ? t : 0 });
  }
  const sizeOf = key => { const [book, n] = key.split(':')[1].split('.'); return packSize(book, +n); };
  const today = saved.reduce((a, p) => a + (p.t > now - DAY * 1000 ? p.size : 0), 0) + [...skip].reduce((a, [k, t]) => a + (t > now - DAY * 1000 ? sizeOf(k) : 0), 0);
  const p = parts.sort((a, b) => a.t - b.t)[0];
  if (!p) return 'nothing to do';
  if (today + p.size > A_DAY) return 'enough for today';
  if (used + p.size > RESERVE) return 'enough for this month';
  await env.USAGE.put('skip:' + p.key, 'trying', { expirationTtl: p.t ? DAY : 3 * DAY, metadata: { t: now } });
  const got = await fetchPack(env, p.id, p.book, p.n);
  if (got.value) { await keep(env, 'pk:' + p.key, got.value, got.t, spentOn(p.size, p.old)); await env.USAGE.delete('skip:' + p.key); return 'saved ' + p.key; }
  const month = 'apibible:' + new Date().toISOString().slice(0, 7);      // the failed requests may have counted too
  await env.USAGE.put(month, String((+(await env.USAGE.get(month)) || 0) + p.size), { expirationTtl: 70 * DAY });
  return `failed ${p.key}: ${got.status}`;
}

// Ten chapters for an offline download. One KV write holds all ten: the free plan allows 1,000 writes a day.
async function pack(env, ctx, id, book, n, headers) {
  const count = packSize(book, n);
  if (!BIBLES.has(id) || !count) return new Response('Not found', { status: 404, headers });
  if (!env.USAGE) return new Response('Downloads need the KV binding', { status: 503, headers });
  const key = `pk:${id}:${book}.${n}`, old = await cached(env, key);
  const send = (value, t) => new Response(value, { headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'X-Fetched': String(t) } });
  const instead = (status, why) => old ? send(old.value, old.t) : new Response(why, { status, headers });
  if (old && Date.now() - old.t < FRESH) return send(old.value, old.t);
  const used = await monthUsed(env).catch(() => 0);           // can't count right now: API.Bible's own limit still applies
  if (used + count > RESERVE) return instead(429, 'Downloads are paused until next month');
  const got = await fetchPack(env, id, book, n);
  if (!got.value) return instead(got.status === 429 ? 429 : 502, `API.Bible ${got.status}`);
  ctx.waitUntil(keep(env, key, got.value, got.t, spentOn(count, old)).catch(() => {}));
  return send(got.value, got.t);
}

export default {
  // Settings -> Triggers -> Cron Triggers, once an hour: 0 * * * *
  async scheduled(event, env, ctx) { console.log('refresh:', await refresh(env)); },
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'Access-Control-Expose-Headers': 'X-Usage, X-Fetched',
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
      const saved = await savedPacks(env).catch(() => null), live = (saved || []).filter(p => BIBLES.has(p.id) && p.t > STALE_BEFORE);
      const [a, e] = await Promise.all([saved ? monthUsed(env, saved) : env.USAGE.get('apibible:' + month), env.USAGE.get('esv:' + day)]);
      const ages = live.map(p => (Date.now() - p.t) / DAY / 1000), sum = l => l.reduce((n, p) => n + p.size, 0);
      // how the hourly refresh is doing: chapters saved (of 3,567), the oldest in days, and how many came in the last day
      const copies = { saved: sum(live), of: BIBLES.size * 1189, oldestDays: ages.length ? Math.round(Math.max(...ages) * 10) / 10 : 0, lastDay: sum(live.filter((p, i) => ages[i] < 1)) };
      return Response.json({ counting: true, month, apibible: +a || 0, apibibleLimit: LIMITS.apibible, day, esv: +e || 0, esvLimit: LIMITS.esv, offline: [...BIBLES], staleBefore: STALE_BEFORE, copies }, { headers: cors });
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
    if (parts[0] === 'pack' && parts.length === 3) {
      const p = /^([1-3A-Z]{3})\.(\d{1,2})$/.exec(parts[2]);
      return p ? pack(env, ctx, parts[1], p[1], +p[2], cors) : new Response('Not found', { status: 404, headers: cors });
    }
    const chap = parts.at(-1) || '';
    const m = /^([1-3A-Z]{3})\.(\d{1,3})$/.exec(chap);
    if (!m) return new Response('Not found', { status: 404, headers: cors });

    if (parts[0] === 'apibible' && parts.length === 3) {
      if (!BIBLES.has(parts[1])) return new Response('Bible not offered', { status: 404, headers: cors });
      const json = { ...cors, 'Content-Type': 'application/json' }, key = `ch:${parts[1]}:${chap}`, cache = notes && env.USAGE;
      if (cache) {                                            // a copy we already have costs no API.Bible request
        const i = m[2] - 1, n = Math.floor(i / PACK), p = await cached(env, `pk:${parts[1]}:${m[1]}.${n}`);
        const one = p && p.value.split('\x1e')[i - n * PACK], hit = one ? { value: one, t: p.t } : await cached(env, key);
        if (hit) return new Response(hit.value, { headers: { ...json, 'X-Cache': 'hit', 'X-Fetched': String(hit.t) } });
      }
      const t = Date.now(), r = await apiBible(env, parts[1], chap, notes);
      const used = await bump(env, ctx, 'apibible'), body = await r.text();
      if (cache && r.ok && whole(body)) ctx.waitUntil(keep(env, key, body, t).catch(() => {}));
      return new Response(body, { status: r.status, headers: { ...json, 'X-Fetched': String(t), ...(used ? { 'X-Usage': used } : {}) } });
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
