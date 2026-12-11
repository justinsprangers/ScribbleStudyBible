# Translation key server (Cloudflare Worker)

Gives every copy of Scribble the NIV, NASB 1995, CSB (API.Bible) and ESV (Crossway) without putting the API
keys in the public app. The app asks the Worker for one chapter; the Worker adds the key, fetches it and
passes it on. Nothing is stored. Free Cloudflare plan (100,000 requests a day).

## Set up (once)
1. dash.cloudflare.com → **Workers & Pages** → **Create** → **Create Worker** (Hello World). Name it `scribble-bible`, **Deploy**.
2. **Edit code**, replace everything with `worker.js` from this folder, **Deploy**.
3. The Worker's **Settings** → **Variables and Secrets** → **Add**, type **Secret**:
   - `APIBIBLE_KEY` = your API.Bible key (api.bible → your app's Dashboard)
   - `ESV_KEY` = your ESV API token (api.esv.org → My API Applications)
4. Copy the Worker's address (`https://scribble-bible.<you>.workers.dev`) into `SHARED` in `js/apibible.js`, bump `sw.js`, commit.

## Limits (shared by everyone using the app)
- API.Bible Starter: 5,000 requests a **month**, non-commercial, 3 copyrighted Bibles (NIV, NASB 1995, CSB). Each chapter viewed = 1 request.
- ESV API: 5,000 a day, 1,000 an hour, 60 a minute, non-commercial, no storing more than 500 verses, no use by AI systems.
- To allow another site (e.g. a custom domain), add it to `ORIGINS` in `worker.js`.
