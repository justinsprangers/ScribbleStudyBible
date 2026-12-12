# Scribble Study Bible: session notes

## Status (2026-12-12, v74, live on GitHub Pages)
- Pen-annotated BSB Bible PWA. Main pieces:
  - **Writing:** pen, highlighter, eraser, lasso, text boxes, sticky notes, notebooks per translation, sermon pages and the BibleNotes link.
  - **Reading and study:** reading plans, Study panel (Parallel, Words, Commentary, Gospels, Cross-refs).
  - **Search:** Words, Topics, Meaning (on-device AI) and Ink (your handwriting).
  - **Sync and safety:** Firebase sync with conflict merge; Trash with Restore; automatic daily backups.
  - **Output and view:** dark mode, print/PDF, side by side, hide margin.
- Self-test page (`test.html`, Settings → Run self-test): 25 checks, all passing.
- **Never verified on the real tablet:** pen feel and predicted points, finger scrolling, real printing, ink search speed and accuracy on real handwriting.

## Recent work (2026-12-11/12, v52–v61)
- v52: Trash (30 days, restore notebooks/sermons/notes/plans); self-test page; Chrome predicted pen points (live only, max 3 points / 40 screen px).
- v53: STEPBible lexicon definitions in Words (`build_lexicon.py`, CC BY 4.0, all 13,205 Strong's ids covered; verse links clickable).
- v54: Worker usage counter (KV `USAGE`, `X-Usage` header, `GET /usage`); app warns at 80%/95% of API.Bible's 5,000/month. **Deployed 2026-12-12**: KV namespace "scribble usage" bound as `USAGE`, Worker version c44fe41f; `/usage` reports counting.
- v55: Study panel full screen (⛶) with A−/A+ for every tab.
- v56: side by side passages (`compare.js`), from the Study header ⇆ and each cross-ref.
- v57: Print / Save as PDF of annotated chapters (`print.js`, Settings + Ctrl+P), always light theme.
- v58: top-bar button hides the notes margin (text column fills the width).
- v59: Words tab Hebrew | Greek (LXX) switch in OT books (`build_lxx_words.py`, Eliran Wong's LXX-Rahlfs-1935 from CATSS/CCAT, **CC BY-NC-SA, non-commercial**). 97.5% of OT verses; gaps are real LXX differences (Jeremiah, Proverbs). Shows LXX occurrences + NT uses. User was reminded that sending CCAT's user declaration is up to them.
- v60: **Ink search** (`handwriting.js`, `hwworker.js`): opt-in, TrOCR small handwritten (MIT, ~63 MB once) in a worker; reads page ink, sticky notes and sermon pages in the background; index `_hw/` is device-only; fuzzy matching; result rings the line. Tested with font-drawn "handwriting" (read exactly) at ~1.6 s/line on PC. Also fixed Search and Reading sharing `id="rtabs"` and `ib.rtab` (Reading's handler took over the search tabs).

- v61: book picker has a verse step (book → chapter → verse grid, or "Go to the start of <chapter>"; one-chapter books go straight to verses; back buttons).

- v62: automatic backups (`backup.js`): daily on-device snapshots (separate DB, 7 daily / 6 weekly / 6 monthly) with Restore + undo; daily backup file to a chosen folder on desktop Chrome/Edge; 14-day download reminder elsewhere. Snapshot/restore/undo/reminder tested in the preview; **folder writing untested** (the preview has no folder picker).

- v63–v68 (user approved all six "other apps have it" items): v63 BSB footnotes (4,854, `texts/fn`, dot on the verse number, notes in Parallel; layout verified unchanged); v64 tags (`_tags` verse tags + #hashtags, My Stuff → Tags); v65 People & places tab (Theographic, CC BY-SA, `texts/dict`, OSM maps online); v66 original-word search (Greek/Hebrew or Strong's, `texts/lemmas.json`); v67 writing space (`extra` on chapter records); v68 pictures in the margin (`images.js`, `_img/<id>`). All tested in the preview; none on the tablet yet. Backup folder set: Drive for desktop, first file written 2026-12-12.
- v69–v74: writing-space lines match the margin; tags via a # button in the Study header; bring-your-own API.Bible/ESV keys (Settings, Check my keys); scribble-out needs 5 stacked passes (cursive "above" no longer erases itself; self-test case); Settings scrolls on short screens; v72–v73 from a forked session (bundled fonts, paired pen/highlighter palette, Just read hides margin); v74 YouVersion Platform Bibles (NASB 2020, AMP, NIrV, NIV UK, LSV, Geneva; NIV/NASB via YouVersion with API.Bible fallback). YouVersion app registered (non-commercial), Biblica + Lockman licenses accepted, `YVP_KEY` in the Worker, app marked LIVE (2026-12-12).

## Next steps
- v79 (2026-12-12): customization: paper color, margin ruling (lines/grid/dots/blank), highlighter strength + underline-marker style, red-letter color, handedness, pick top-bar buttons, open to today's reading. Tested in the preview.
- v78 (2026-12-12): Settings is a full screen with sections (Appearance, Writing, Touch & phone, Reading, Bibles & keys, Search, Account & sync, Backups & files, Help & about), switches, sidebar/chips. Customization ideas offered to the user (not built).
- v77 (2026-12-12): straight highlighter snaps to the middle of the text line (Settings toggle); underlines left free on purpose. Tested in the preview, not on the tablet.
- v76 (2026-12-12): plans can go under a chapter a day (parts of chapters); phone mode (simple top bar, hand button Scroll/Highlight, scroll strip). Tested at phone size in the preview only; ask how it feels on the real phone.
- API.Bible Starter slots now CSB, NLT, NKJV (v75, 2026-12-12).
- User staying on the free github.io address (no custom domain); switching later strands device-only data (different origin), so sync/export first.
- User tried the tablet (results not reported yet); ask how ink search does on real handwriting.
- If ink search reads real handwriting poorly: consider `trocr-base-handwritten` (bigger, better) as an option, or better line splitting.
- **Later goal, a polished app for others:** nothing tied to one user (keys only on each device); privacy policy + delete-my-data before others sync; Sign in with Apple needed on iOS if Google sign-in is offered; $0 until it earns money; onboarding; **remove the LXX word study (non-commercial) before any commercial release**; NIV etc. are non-commercial under API.Bible terms too.
- CCAT user declaration: user chose not to send it (2026-12-12). Its clause 3 (control access) doesn't strictly fit a public repo; fine for a free personal app, but move `texts/lxxwords/` + `texts/lxxocc/` out of the public repo if CCAT objects or before a public product.

## Decisions & gotchas
- AI features run on the device (free, offline, private): Meaning search and ink search. No chat API.
- Shared limits: API.Bible Starter 5,000/**month** and max 3 copyrighted Bibles; ESV 5,000/day; YouVersion unpublished (raised after Make Live). Tyndale's NLT API shuts down 2027-01-01 (use API.Bible).
- Live translations (NIV, ESV, NASB, CSB) come through the Cloudflare Worker `scribble-bible`; never stored or cached; ESV text may not be processed by AI (check status codes/verse counts only). API.Bible limit 5,000 calls/month shared; ESV 5,000/day.
- Ink sits on the BSB (fixed layout, page 1080 wide, saved coordinates layout 2). Never change font/size/margins without bumping `LAYOUT`.
- Finger scrolling is hand-made (`touch-action: none`) so the stylus never pans. Galaxy S Pen's button never reaches the browser, hence the thumb eraser.
- Native `confirm/prompt/alert` answer Cancel in the desktop pane: always use `ask()`.
- Nave's refs are KJV-based (a few off by one); Study-panel translations are matched by verse number.
- Commentary data (~234 MB) is gitignored; missing books load live from bible.helloao.org.
- Preview pane storage can reset when the preview restarts (seen twice); not app code.
- Worker code can't be scripted into Cloudflare's editor (cross-origin iframe): copy `worker/worker.js` to the clipboard (PowerShell `Set-Clipboard`), Ctrl+A / Ctrl+V in the editor, Deploy.
- Testing in the preview: synthetic pen events need `setPointerCapture` stubbed; model downloads take >45 s, so start them in the background and poll.
- Text pulled from web data can have malformed rows (e.g. LXX word list lines missing a column): read the last column, not a fixed index.

## Log
- 2026-12-12: v69–v74 (keys, scribble fix, YouVersion Bibles); v63–v68 footnotes, tags, people & places, original-word search, writing space, pictures; v62 automatic backups; v61 verse picker; Worker usage counter deployed.
- 2026-12-11: v52–v60 (above). Earlier same day: v28–v51 rename to Scribble, icon, notebook sheet, Just read, eraser/scribble out, thumb eraser, wider margin, docked panels keep text size, Gospel synopsis full screen, sync recovery + offline merge; review fixes (bookmark tabs, double sync listener, failed-upload state).
- 2026-12-11: v27 Cloudflare Worker for shared translations; v25 toolbar icons + reading plans; v22 Firebase sync; v19 lasso; v20 sermon notes + BibleNotes link.
- 2026-12-10: v18 own public repo; v17 dark mode + red letter; v16 Hebrew/LXX/Greek NT texts; v15 synopsis; v13 commentaries + parallels; v10–v12 Words tab, verse-level My Stuff; v9 notebooks, in-app dialogs; v8 Study panel; v7 sticky notes, bookmarks, My Stuff; v6 modules + scrolling; v5 Topics + Meaning search; v2–v4 SVG ink, zoom, text boxes, column blocker, straight highlighter; v1 test version.
