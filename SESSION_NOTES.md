# Scribble Study Bible (InkBible repo): session notes

- 2026-12-11 (v22): Firebase sync built and tested signed in (upload, live download, other users blocked). Firestore created (nam5, production rules from README), Google sign-in on, github.io authorized. Menu is now a Settings gear.
- 2026-12-11 (v25): toolbar icons (yellow marker, labeled Reading / My stuff / Study / Settings, Tabler MIT). Reading plans + tracker built (reading.js): year, chronological (own order), OT+NT streams, custom, topic (Nave's + Meaning search, per-book cap); Today / Plans / Progress; auto check-off with Settings switch; BibleTracker backup import. Tested in preview: plan generation (all 1189 chapters, no duplicates), streak, uncheck, behind + shift, import, auto-log on Psalm 117. Not tested: real tablet/phone, two devices syncing the log.
- **In progress (2026-12-11):** shared translation server. Done: worker/worker.js + README, app reads NIV/NASB/CSB (API.Bible IDs 78a9f6124f344018-01, b8ee27bcd1cae43a-01, a556c5305ee15c3f-01) and ESV through `SHARED` in js/apibible.js (empty until deployed). User's API.Bible app 'Scribble Bible Study' (Starter: 5,000 calls/MONTH, those 3 Bibles). ESV application form filled, waiting on user's OK to submit. Next: user signs in to Cloudflare; create Worker, user adds secrets APIBIBLE_KEY/ESV_KEY, set SHARED, test (count verses only: ESV terms forbid AI processing its text).
- 2026-12-11 (v21): renamed to "Scribble Study Bible" / "Scribble". Display text only; storage ids unchanged. Repo/folder/URL rename pending user decision.

## Status
- 2026-12-10: test version built. Full BSB (66 books, 31,086 verses; the 16 verses the BSB omits are missing as expected), headings, poetry, red letter. Pen, highlighter, stroke eraser, undo/redo, per-chapter save (IndexedDB), export/import, full-text search with scope, reference jump, book/chapter picker, NIV side panel (live API.Bible + FUMS), offline service worker.
- Verified in the desktop browser pane: rendering, mouse drawing, saving across reloads, eraser, undo, search, reference parsing, verse anchoring on reflow.
- **Not verified:** S Pen feel, latency, pressure, side-button erase, finger scrolling and momentum (all need the tablet). The NIV panel is untested because there's no key yet.

- 2026-12-10 (v2, after user feedback that the pen felt glitchy): ink moved from a viewport canvas to smoothed SVG paths inside the page (pressure-width outline + round ends; the highlighter goes under the text). Added zoom (pinch, Ctrl+wheel, − % +) with horizontal pan and a Lock zoom option, full screen, text boxes (T tool, Times New Roman 14 by default), and the margin moved to the left (layout 2; old ink migrated). Browser-tested on desktop.
- 2026-12-10 (v3): user's idea: a "Keep ink inside its column" setting (pen blocked at the margin/text line) makes a left/right margin setting safe. Both added; switching was tested both ways in the browser.
- 2026-12-10 (v4): straight highlighter on by default (start to end point, level within ~12°), with a ⟶ toggle for freehand.
- 2026-12-10 (v5): search tabs Words / Topics / Meaning. Topics = Nave's (BibleData CSV, CC BY 4.0; 5,319 topics, ~75k refs) with reference chips, expandable verse text, and See-links. Meaning = on-device semantic search: verse vectors from `build_semantic.py` (bge-small-en-v1.5 q8, verse ± neighbors + heading, int8), query embedded in the browser with Transformers.js 3.8.1 (opt-in, ~50 MB first load). Tested: model load 8.5 s, search ~0.2 s. Good for plain topics (e.g. "God's care when I'm worried" → Lk 12, 1 Pet 5:7, Mt 6:33), weaker for situational queries (conflict query missed Mt 18:15).
- 2026-12-10 (v6, phase 1 of the Olive Tree plan): `app.js` split into ES modules in `js/`; continuous scrolling through chapters (default on, Menu switch). Browser-tested: old ink lands exactly as before, scrolling loads/drops chapters, one-chapter mode, ‹ ›, reference jump, text box, eraser, undo, margin side, Words/Meaning search.
- 2026-12-10 (v7, phase 2): sticky notes (note tool; icon on the page, panel with typed text + handwriting, drag to move with the note tool), bookmarks and ribbons (`_marks`, tabs on the page edge), Back button (jumps only, not ‹ › or scrolling), History (chapters stayed on ≥3 s, localStorage `ib.hist`), My Stuff drawer (Bookmarks / Notes with typed-text filter / History). Browser-tested with the mouse; test items removed afterward.
- 2026-12-10 (v8, phase 3): Study panel (Study button; docks beside the page on wide screens). Parallel: BSB (red letter) + BLB/KJV/WEB/YLT from `texts/` (built by `build_texts.py` from GospelParallels' sources) + live NIV (the NIV drawer was folded into this). Cross-refs: OpenBible (votes ≥ 1, 341k), top 25 + show all. Follows the reading line; tapping a verse number focuses it. Browser-tested incl. docked 1280×800, cross-ref jump + Back. Relayout now keeps the scroll position.
- 2026-12-10 (v9, user feedback): sticky notes couldn't be deleted because native `confirm()` returns Cancel in the desktop pane; all pop-ups now use the in-app `ask()` dialog. Thickness = 3 one-tap dots (pen and highlighter separately). Hold the pen still ~0.55 s → stroke straightens (pages and sticky notes). **Notebooks**: translation switcher (top left), each notebook its own ink; new read-throughs; API.Bible translations can be added (user plans ESV, NASB, CSB keys; ESV needs its own adapter since it's api.esv.org). NIV toolbar button removed (NIV is in Parallel or an NIV notebook). Fixed: verse jumps landing a verse short on short screens.
- Storage note 2026-12-10: Job 5's test dot and `_marks` disappeared between sessions; not deleted by app code as far as I can tell (maybe site data was cleared). Asked the user.

- 2026-12-10 (v10, phase 4): Study panel **Words** tab from the Berean interlinear tables (`build_words.py` → texts/words 30 MB + texts/strongs 8 MB): verse interlinear (Hebrew RTL), parsing, BSB renderings with counts, every occurrence. Finger tap on a page word, or pen/mouse tap with the Words tab open, looks it up (BSB pages only). No definitions yet: candidate is STEPBible TBESG/TBESH (CC BY, ~8 MB raw), needs the user's OK to download; `HAS_LEX` in words.js turns it on.

- 2026-12-10 (v11): My Stuff Notes is verse-level: ink grouped by anchor verse (margin ink as a thumbnail, text-column ink as highlight/underline on the verse text), search also matches the BSB text of marked verses and color names, named color categories with a filter. Handwriting recognition deferred (user: "save for later").
- 2026-12-10 (v12): strokes store `vs` (verse span, reading order in the text column); My Stuff lists them under every covered verse. Verse text follows the active notebook's translation with a picker (`ib.stuffTr`); API translations fall back to BSB. Strokes in chapters not opened since v12 still list under their anchor verse only.
- 2026-12-10 (v13, phase 5): Commentary tab (19 English commentaries from bible.helloao.org, each with an About background, user asked for "all of them" with backgrounds; skipped Dutch/German, duplicate Calvin, TSK, quoting/spurious lists) and Gospels tab (pericope table, side-by-side modal). Study tabs now sit on their own row. Commentary data (~234 MB) is gitignored by the user's choice; missing books load live from bible.helloao.org per chapter, cached for offline (v14).
- 2026-12-10 (v15): Gospels tab rebuilt as the GospelParallels tool (user: the first version "doesn't fully capture the idea"): shared/unique highlighting with the same STOP/GSTOP/norm rules, word tracing, text picker incl. Greek from texts/words (Strong's matching, parsing tip, Word study link), full synopsis modal with passage picker, find, arrow keys. Not ported: per-passage notes (InkBible has its own), Gospel-order list, font size.
- 2026-12-10 (v16): original-language translations Hebrew/Greek (WLC from Berean tables + SR Greek NT) and LXX/Greek (Brenton LXX renumbered + SR), user request. LXX gaps ~507 verses (genuine differences + unmapped spots in 1 Kings/Proverbs/Exodus 35-40); headings stay English.
- 2026-12-10 (v17, phase 6): dark mode (Match device/Light/Dark) + red letter toggle. Phase 7 (text-to-speech) skipped by the user. Next: publish (own public repo + Pages), then phase 8 Google Drive sync (user chose Google sign-in; needs their OAuth client ID and the github.io origin).
- 2026-12-11 (v19): lasso tool (`lasso.js`): select strokes ≥50% inside the loop on one page; move/resize via SVG transform while dragging, baked into points on release (re-zoned + re-anchored); recolor, copy (+24 offset), delete; undo ops `{page, edit:[{s,before,after}]}` and `{page, adds}`. Tested in the preview (script + real mouse drag); not tested with the S Pen.
- 2026-12-11 (v20): sermon notes, both ways (user's choice): sermon pages (`_sermon/<id>`, wide note panel with title/date/speaker/church/passages + typed text + handwriting) and a read-only BibleNotes link (its sync endpoint, Sermon notes only, cached in `_bnotes`). Microphone markers in the gutter beside each passage (brown = yours, blue = BibleNotes). Tested in the preview incl. the BibleNotes mock server; the real Apps Script deployment wasn't tested (CORS from github.io should match how BibleNotes itself calls it).
- Preview pane storage can reset when the preview restarts (seen twice); not app code.

## Next steps
- **Roadmap (user's picks, 2026-12-11), in this order:** 1) lasso select: done v19; 2) sermon notes: done v20 (both ways: sermon pages written in InkBible (blank handwriting page per sermon with date, speaker, passages, linked from those verses) + BibleNotes' sermon notes shown on their verses); 3) sync on **Firebase** (Auth + Firestore, free Spark plan; user switched from Google Drive on 2026-12-11: Drive's browser tokens expire hourly and need re-sign-in pop-ups, flaky in iOS home-screen apps, and public use may need Google review; Supabase free projects pause after a week idle); 4) lexicon definitions (STEPBible TBESG/TBESH, CC BY); 5) two passages side by side; 6) print/PDF of annotated chapters; 7) handwriting search (needs a recognition engine). Straight-line snap already exists (hold pen still ~0.55 s). Skipped: text-to-speech, reading plans, memory verses, verse images.
- **Later goal: a polished app for other people.** Keep in mind now: nothing tied to one user (keys only in each device's storage, no personal defaults); NIV only with each user's own API.Bible key (API.Bible terms: non-commercial); sync data lives in the user's Firebase project, so a privacy policy + delete-my-data are needed before others use it; Sign in with Apple is required on iOS if Google sign-in is offered; user wants $0 until the app earns money (Spark plan needs no card; check current free limits before building); onboarding/help screens; an accessible font-size option would need ink reflow (layout is fixed today).
- Publish: user publishes the repo from GitHub Desktop and turns on Pages (main, root).

## Decisions & gotchas
- AI search is on-device (free, offline, private) rather than a chat API. A Claude/API "explain" layer is possible later but would need a key and internet, and its references must be checked against the local text.
- Nave's verse numbers are KJV-based; a few refs may be off by one against the BSB.
- A new app, not part of the GospelParallels repo. Parallels stays public-domain only; InkBible will reuse its code and data as a tool.
- Ink sits on the BSB (fixed, offline). The NIV is read-only beside it, never stored (API.Bible: 30-day cache refresh, FUMS, no alterations, non-commercial).
- Finger scrolling is done by hand (`touch-action: none`), because Chrome would otherwise pan on stylus drags too.
- The v1 viewport canvas lagged a frame behind native scrolling and flickered on pen-up, which felt glitchy. SVG in the page fixes both and has no canvas size limits.
- Margin side is switchable because ink is stored per column (`z`) in left-margin coordinates. Only ink that crosses the column line (drawn before v3, or with the blocker off) misplaces after a switch.
- `sw.js` fetches with `cache: 'no-cache'`; plain `fetch` served stale `app.js` from the HTTP cache.
- The USFM `\d` (psalm titles) holds verse 1, so it's parsed as a verse block, not a heading.

## Log
- 2026-12-11: v20: sermon notes + BibleNotes link.
- 2026-12-11: v19: lasso select.
- 2026-12-10: v18: own public repo (MIT) for GitHub Pages; PNG/maskable icons. Waiting on: publish from GitHub Desktop + enable Pages. Then sync (now Firebase).
- 2026-12-10: v17: phase 6 dark mode + red letter.
- 2026-12-10: v16: Hebrew, Septuagint, Greek NT texts.
- 2026-12-10: v15: synopsis with shared/unique highlighting and Greek.
- 2026-12-10: v13: phase 5 commentaries + Gospel parallels.
- 2026-12-10: v12: verse spans, translation-aware My Stuff.
- 2026-12-10: v11: verse-level My Stuff, marked-verse search, color categories.
- 2026-12-10: v10: phase 4 Words tab and word taps.
- 2026-12-10: v9: in-app dialogs, thickness dots, hold-to-straighten, notebooks per translation.
- 2026-12-10: v8: Study panel (parallel translations, cross-references).
- 2026-12-10: v7: sticky notes, bookmarks/ribbons, back/history, My Stuff.
- 2026-12-10: v6: modules + continuous chapter scrolling.
- 2026-12-10: v5: Topics (Nave's) + Meaning (semantic) search.
- 2026-12-10: v3: column blocker + margin side setting.
- 2026-12-10: v2: SVG ink, zoom/pan/lock, text boxes, left margin.
- 2026-12-10: Checked API.Bible terms; built and browser-tested the test version.
