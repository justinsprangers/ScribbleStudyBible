# Translation key server (Cloudflare Worker)

Gives every copy of Scribble the CSB, NKJV and downloadable NIV (API.Bible), the NIV, NASB and others online (YouVersion) and ESV (Crossway) without putting the API
keys in the public app. The app asks the Worker for one chapter; the Worker adds the key, fetches it and
passes it on. API.Bible's NIV, CSB and NKJV chapters are kept for 29 days so one request serves everyone (below); no other Bible text is stored. Free Cloudflare plan (100,000 requests a day).

## Set up (once)
1. dash.cloudflare.com → **Workers & Pages** → **Create** → **Create Worker** (Hello World). Name it `scribble-bible`, **Deploy**.
2. **Edit code**, replace everything with `worker.js` from this folder, **Deploy**.
3. The Worker's **Settings** → **Variables and Secrets** → **Add**, type **Secret**:
   - `APIBIBLE_KEY` = your API.Bible key (api.bible → your app's Dashboard)
   - `ESV_KEY` = your ESV API token (api.esv.org → My API Applications)
   - `YVP_KEY` = your YouVersion Platform App Key (platform.youversion.com → Apps), for the YouVersion Bibles
4. Copy the Worker's address (`https://scribble-bible.<you>.workers.dev`) into `SHARED` in `js/apibible.js`, bump `sw.js`, commit.

## Counter, shared cache and feedback (one KV namespace, free)
Lets the app show how much of the shared limits is used (Settings ⚙) and warn everyone at 80% and 95%.
1. dash.cloudflare.com → **Storage & Databases** → **KV** (Workers KV) → **Create** a namespace named `scribble-usage`.
2. Open the `scribble-bible` Worker → **Settings** → **Bindings** → **Add** → **KV namespace**: variable name `USAGE`, namespace `scribble-usage`. Save.
3. **Edit code**, replace everything with the current `worker.js`, **Deploy**.
4. Check: open `https://scribble-bible.<you>.workers.dev/usage`. It should say `"counting":true`.

It stores only numbers (`apibible:2026-12` = requests this month, `esv:2026-12-12` = today), which expire after 70 days.
Counts are approximate (two requests at the same instant can count once) and start from zero when you set it up,
so the first month reads low. Free KV allows 1,000 writes a day, far above what the API.Bible limit allows.
Without the binding chapters still load, but without counts, the cache or feedback.

**Shared cache** (`ch:<bible>:<chapter>`, and `pk:<bible>:<book>.<n>` = ten chapters at once for offline downloads): API.Bible allows cached text if it is refreshed at least every 30 days
([their rule](https://care.api.bible/article/401-caching-content), checked 2027-01-01). Each NIV/CSB/NKJV chapter is kept 29 days at most; the hourly refresh
(below) replaces it before that, and a missing one is fetched when someone opens it. All three Bibles are 3,567 chapters, so 5,000 requests a month are enough for any
number of people. Never lengthen `KEEP` past 30 days. The ESV (500 verses at most) and YouVersion text must not be kept this way.
Downloads are counted from the saved `pk:` keys (`spent` = what a part has cost this month), not one by one. They stop at 4,500 requests in a month, so reading never runs out because of them.
If API.Bible or a publisher asks for a correction or removal, set `STALE_BEFORE` (or take the Bible out of `BIBLES`) at the top
of `worker.js` and Deploy: devices drop their copies within half a day of being opened online.

## Hourly refresh (keeps all three Bibles saved)
Without it, a chapter can cost two requests: one when somebody reads it, one when somebody downloads that Bible. With it, the
Worker fetches the missing or oldest ten chapters once an hour (`refresh()` in `worker.js`, at most `A_DAY` = 152 chapters a day), so every copy is
replaced about every 25 days and reading and downloading come from the saved copies. It uses 4,000 to 4,500 requests a month however many
people use the app, and stops at 4,500. There's no room for a fourth Bible.
1. Paste the current `worker.js` (**Edit code** → **Deploy**).
2. The Worker's **Settings** → **Triggers** (or **Trigger Events**) → **Add** → **Cron Trigger**: `0 * * * *` (once an hour). It can take 15 minutes to start.
3. Check `/usage` the next day: `copies.lastDay` should be about 130 to 150. After the first full round `copies.saved` is 3567 and `copies.oldestDays` stays under 27.

A part that fails waits a day (`skip:` keys). To stop the refresh, delete the Cron Trigger; everything else keeps working.

**Feedback** (`feedback:<time>`): messages from *Send feedback* in the app. To read them: dash.cloudflare.com →
**Storage & Databases** → **KV** → `scribble-usage` → **KV Pairs**, and search for the prefix `feedback:`. Kept a year; at most 100 a day.

## Limits (shared by everyone using the app)
- API.Bible Starter: 5,000 requests a **month**, non-commercial, 3 copyrighted Bibles (NIV, CSB, NKJV; chosen under Plan → Edit Plan on api.bible). A chapter costs 1 request when nobody has opened it in the last 29 days, otherwise none.
- YouVersion Platform: free, non-commercial only (no ads, nothing behind a paywall); limit not published, raised after you press **Make Live** in the portal. Only the Bibles whose licenses you accepted.
- ESV API: 5,000 a day, 1,000 an hour, 60 a minute, non-commercial, no storing more than 500 verses, no use by AI systems.
- To allow another site (e.g. a custom domain), add it to `ORIGINS` in `worker.js`.
