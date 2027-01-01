# Scribble Study Bible: session notes

## Status (2027-01-01, v149 live on GitHub Pages)
- Pen-annotated BSB Bible PWA. Main pieces:
  - **Writing:** pen, highlighter (snaps to the text line), eraser, lasso, text boxes, sticky notes, pictures, writing space, notebooks per translation, sermon pages (with Import…).
  - **Reading and study:** reading plans (down to parts of chapters), Study panel (Parallel, Words, People & places, Commentary, Gospels, Cross-refs), tags, footnotes.
  - **Search:** Words, Topics, Ink (your handwriting), Greek/Hebrew/Strong's.
  - **Bibles online:** YouVersion (NIV, NASB 1995/2020, AMP, NIrV, NIV UK, LSV, Geneva), API.Bible (NIV offline, CSB, NKJV; NLT with an own key), ESV; own keys optional.
  - **Sync and safety:** Firebase sync with conflict merge; Trash with Restore; automatic daily backups.
  - **Look and devices:** device modes Tablet / Phone / Computer (auto-detected, Settings override); full-screen Settings with sections; customization (paper, margin ruling, highlighter strength/style, red-letter color, handedness, top-bar button picker, start screen); dark mode, print/PDF, side by side, hide margin.
- Self-test page (`test.html`, Settings → Help & about → Run self-test): 56 checks, all passing.
- Intro tour (v111, reworked v112 per device mode); since v147 a how-to-use-it tour runs first. Both in Help & about.
- **Not yet on real devices:** v111–v112 (tour, device modes, phone word snap, two-finger scroll while highlighting, More menu). Detection was only checked in the desktop emulator (touch tablet emulation isn't available there; Tablet tested via the override).
- User tested v95–v106 on the tablet (all good) and confirmed the phone eraser works after v110.
- **Not yet verified on real devices:** v107–v110 (settings search, Read today, Color key/schemes/recolor, writing-space amounts + full width below text, margin long-press menu, undo reveal, hold-to-straighten fix), real printing.

## Next steps
- v150 (2027-01-01, committed, **not pushed**): commentary downloads (Settings, favorites first), *Bibles to show* hides translations everywhere (synced), and the commentary index no longer misses 227 chapters (the build stopped at the count of chapters with notes; Scofield 163, Luther 39, Keil 11). Tested in the preview at computer and phone size with real downloads: Tyndale and Scofield match the local files, Calvin (47 MB) in 5 s, stop, cut-off, favorites. Not on a real phone or iPad yet.
- v149 (2027-01-01, live): the user swapped the NLT for the NIV in the API.Bible plan, so the NIV can be downloaded and the NLT needs an own key (old NLT downloads are deleted). Online the NIV still comes from YouVersion first. Tested with made-up chapters; the v149 worker is deployed and returns the real NIV. January's budget: the NLT test used about 1,200 requests, so only about two full Bibles fit before the 4,500 pause; download the NIV first. **Open:** Biblica's license bars AI features; the user keeps Ink search and is to email Biblica for written permission.
- v148 (2027-01-01, live): offline CSB/NLT/NKJV downloads; AI Meaning search removed (topic plans now match words). Tested in the preview with the real server code and made-up chapters: renewal, expiry, monthly limit, resume, remove, withdrawal. The v148 worker is deployed; a real NLT download on the live site took 65 s (9.5 MB, all 1,189 chapters, read with the network blocked). Downloads are counted from the saved packs (`monthUsed`, deployed with v149); the old way inflated January's `apibible:2027-01` counter by about 1,100.
- v147 (2027-01-01, live): privacy page, Send feedback, how-to-use-it tour (first run on new devices), accessibility fixes, and a shared 29-day cache for CSB/NLT/NKJV on the key server. Its worker is deployed (feedback route answers). **User's step:** compare the Firestore rules in the console with the README's. Signed-out access was checked from outside: reads, writes and deletes all refused. Not tested: removing the sign-in record in *Delete my cloud data* (needs a real account).
- Bible access research (2027-01-01): CSB/NLT/NKJV/ESV aren't on YouVersion; the ESV is licensed offline only to organizations; API.Bible allows offline storage refreshed every 30 days, built in v148. API.Bible Pro is $29 a month for all its Bibles.
- Proposed, waiting for the user: simpler start for new devices only.
- v146 (2027-01-01, live): Calvin's own Latin translation, printed beside the English verses, is left out (`js/latin.js`, when shown; data files unchanged).
- v145 (2026-12-31, live): notes sorted between Parallel (wording) and Cross-refs (references, "From the footnotes"); no BSB notes unless BSB is picked; passages linked in every Bible's notes; links open Cross-refs.
- v144 (2026-12-31, live): favorite commentaries (`marks.commFavs`, synced, newest list wins); phone footnote taps fixed: tap movement is measured from the pointer (highlights snap to words, so a tiny roll looked like a stroke), the card survives a few px of scroll, bigger dots, no palm size limit on phones.
- v143 also (2026-12-31, user): commentary picker lists who comments on the verse, with label, tradition, good-for and length; coverage table by Bible section. The local Tyndale file for Jude held Judges (fixed at the source, re-downloaded; online readers were fine).
- v143 (2026-12-31, live): footnotes open in a card on the page; dots and notes for the online translations. The new `worker/worker.js` is deployed (2026-12-31). Checked with real chapters: verse text identical with and without notes for all 12 online Bibles. The sources send no notes for the NKJV, NIrV, LSV and Geneva. The CSB's cross-references come as footnotes and are dropped.
- v142 (2026-12-30, live): sticky notes move by dragging (finger: hold first) and take a highlighter color; the note panel resizes, also when shared with Study; Study follows the verse in the middle of the screen (`reading()`), or the one just jumped to. Tested with simulated pen and touch; on the tablet check that writing near a note doesn't drag it.
- v141 (2026-12-29, live): the picture button moved from the toolbar into ⋯ More (user never used it).
- v140 (2026-12-29, live): lasso *To notebook…* (move or copy to the same chapter in another notebook) and a lasso that carries on after running off the screen. Tested with simulated pen and touch; on the real tablet check that the pen coming back within 1.5 s is picked up at every edge (`WAIT` in lasso.js, `EDGE` in geometry.js to tune).
- v139 (2026-12-29, live): Settings → Writing → *Match my pens* + *Pen thickness* slider (user's two tablets drew the same width differently; it's the pens' pressure). Simulated pens match exactly; the user still has to do it on the real tablets (good one first = model). Old thick ink stays: no record of which tablet drew it.
- v138 (2026-12-28, live): phone **View** button (view only: one finger scrolls, tools away, nothing gets marked; remembered; off at first). Tested with simulated touch only; try it on the real phone.
- v137 (2026-12-25, live): tag groups and subgroups in My Stuff → Tags (`tagview.js`), with rename, reorder, merge, delete and *Load a sorting file…*; Mine search and the Study tag bar use the shown names; restoring a backup reloads tags. Tested in the preview with the real Olive Tree export (331 tagged verses sorted, 0 mismatches). **User's step after pushing:** on one device, once it has synced, My Stuff → Tags → Edit groups → Load a sorting file… (`scribble-tags-sorted.json`, in Downloads, private); sync carries it to the others.
- v136 (2026-12-25, live): adding a color is only in Settings (no + on the toolbar); reopening search brings the last results back (tab, opened topic, scroll place) while the box still holds that search. The scroll place is saved on the tap that closes the list, since a hidden list forgets it. Checked in the preview at phone, 1000 px and 1400 px widths; try it on the tablet and phone.
- On the real tablet, check v134–v135 (only simulated touch so far): dragging tabs with finger and pen (few tabs, and a full strip with a hold first); Study never moving the page; cross-reference letters readable on the page (Matthew 2:15), also in the live NIV.
- On the real tablet and phone, try v130: Study open in one tab and closed in another; Gospel parallels in its own tab.
- On the real tablet and phone, try v127 tabs: flipping between a passage and a full-screen sermon, writing with the pen in the sermon tab.
- On the real tablet, check v133's highlighter ends and v126: the "Finished …?" bar, sermon notes with Study open.
- On real devices, check v117–v122: phone toolbar in 2 rows + short book names; Copy verses (Share… on phone, editable box for partial verses); square highlighter ends; My Stuff passages with only the highlighted words colored; that the startup highlight update ran (restore point "Before updating highlights").
- User imports the sermon file (49 sermons: photo backlog + BibleNotes' 8; kept outside the repo, private) via My Stuff → Sermons → Import… on one device; sync carries it to the rest. Optional later: photo attach + Extract with the user's own API key.
- Try v112 on the real tablet (should auto-detect Tablet; pen present) and phone (finger highlights, word snap, two-finger scroll, ⋯ More).
- Maybe later (user's idea): word snap on tablet/computer too.
- Ideas offered, not started: export a passage's notes to Markdown; Hebrew stress in the Words pronunciation line.
- If erased ink ever comes back after sync: make merge.js remember deletions (today it unions strokes, so a delete during a conflict returns once).

## Decisions
- Tabs (2026-12-23, user): they stay on the device, never synced; usually 2 open. No limit on the number (user, v132: the cap of 4 was "silly and inconvenient").
- Sermons (2026-12-17): Scribble owns sermon notes; BibleNotes stays the library for everything else (books, resources, topical). Fields from paper notes: date, church, speaker, title, series, Text (passage preached → page marker), related verses (links only), notes typed as written with [?] for unclear words. Photos are not kept (space). Reading photos = AI one-off; no in-app OCR (handwriting + layout too unreliable).
- Device modes (2026-12-17, user's design): Tablet = primary, full UI; Phone = no pen, finger highlights by default, everything else kept (right-hand buttons under ⋯ More), scroll by strip + two fingers; Computer = no pen, typed text boxes with the T tool as before, Study open by default. Read/Study/Write and saved layouts removed; layout settings reset to defaults once (user chose reset). Docked pen tools stay as a setting.
- Cross-reference letters (2026-12-25): OpenBible votes keep deciding which references show and in what order; the Treasury of Scripture Knowledge only supplies the phrases. Strongest group first, so letters may run c, b, a.
- Annotation scheme (Simple study): black/white + yellow notes & comprehension, red context (people, places, customs), blue questions, green themes, pink application. Names live in `_marks.colors` (user's data, not in the repo).

## Log
- v135 (2026-12-25, user): drag tabs to reorder; opening Study no longer scrolls the page (it used to pull its last verse back into view, measured 1,100 px after reading on) and it opens on the verse you're reading.
- v134 (2026-12-25, user): lettered cross-references like Olive Tree's: a, b, c in the verse (panel and page), references grouped by phrase, strongest group first. 84% of references carry a letter; the rest are under "More for this verse". Tested in the preview (BSB, WEB, NIV, phone size).
- v133 (user): highlighter color reaches a quarter of its width past the pen, halfway between the old ends and v126's exact ones (which felt like starting too far behind). New highlights only.
- v132 (2026-12-23, user): no more 4-tab limit; the tab strip scrolls sideways, ＋ stays at the right end.
- v131 (2026-12-23, user): the "Finished …?" bar waits until the chapter has nearly scrolled off the top (was: last verse at the bottom of the screen), and stays up into the next chapter.
- v130 (2026-12-23, user): each tab keeps its own Study panel (open/closed, Study tab, verse); full-screen views (Gospel parallels, side by side, Study, Reading, My Stuff) can be tabs (*To tab*, or New tab menu). Fixed an old race where a slow Study load drew over what you'd moved on to. Preview tested only (tablet, phone sizes).
- v129 (2026-12-23, user): decluttered top bar: right-hand buttons in ⋯ More (Study stays), ‹ › removed, tools no longer shift between pen and highlighter, search box about 3x wider at 1280 px (a Search button on narrower tablets). User confirmed v128 opens fine.
- v128 (2026-12-23): user got a blank screen right after v127 went live. Likely cause (reproduced, not confirmed on the device): old page file + new code while GitHub Pages was still refreshing. Updates are now all-or-nothing (fingerprints from `release.py`), and a failed start repairs itself once, then shows a message with the error.
- v127 (2026-12-23): tabs (`tabs.js`): up to 4 screens, each a Bible place with its own notebook and Back/Forward, or a sermon filling the screen; strip under the top bar with two or more; New tab button (⋯ More on phone), To tab / To side in a sermon, Alt+1–4. Also: an open sermon now takes over changes synced from another device, and closing it only saves real edits (before, it could overwrite newer notes). Tested in the preview (tablet and phone sizes, simulated pen).
- v126 (2026-12-23, user's list): Forward button beside Back, clearer pair with captions and destinations in the tooltips; pen/highlighter keep the same color pair; highlighter color starts and ends exactly at the pen (tiny ones dropped); auto mark-as-read now asks first; Study and sermon/sticky notes share the space instead of overlapping; one-chapter-at-a-time setting removed; Study opens at your current place after a jump. Tested in the preview with simulated pen input.
- v125 (2026-12-18): My Stuff colors just the marked words in live-translation notebooks too (user's NIV notebook showed whole verses): the listed chapters' live text is fetched like Parallel (in memory while the drawer is open, credit line at the end, BSB + whole verse if offline). Search still matches the BSB text there.
- v124 (2026-12-18): Copy verses: first verse is a dropdown too (`#cpStart`, 1..last); the through-verse list starts at it and moves up if needed.
- v123 (2026-12-18): My Stuff Notes: type chips work again (color-chip handler was overwriting them); one color chip per meaning (pen + its highlighter partner, or same name; split dot), naming sets both; Notebook filter (`ib.stuffNb`); records cached per drawer opening (cleared on writes/sync) and 40 chapters shown before Show more, so filter taps are instant.
- v122 (2026-12-18): existing highlights updated to the new My Stuff system by `hlupdate.js` on startup (off screen, all notebooks, restore point first, results sync). Tested with old-style strokes in the preview; not yet seen on the user's real data.
- v121 (2026-12-18, user's clarification): My Stuff shows the whole verse with only the highlighted words colored (per-stroke color), and highlights that share a verse form one passage entry (v16–17), so a highlight running across verses stays together. `q` entries now carry word indexes.
- v120 (2026-12-18): My Stuff shows just the highlighted/underlined words (stroke `q`, filled on save and when a chapter opens; search still matches the whole verse). Highlighter ends square instead of round; phone word snap insets ends by w/2 so they stop at word edges.
- v119 (2026-12-18): copy preview is an editable textarea (partial verses: trim, then Copy/Share send the box as is); option changes regenerate it.
- v118 (2026-12-18): Copy verses (`copy.js`, Study header ⧉ Copy): translation (English only, Parallel picks first, `ib.copyTr`, default NIV), through-verse, verse numbers (`ib.copyNums`), preview, Copy (clipboard) / Share… (navigator.share, phones). Text + newline + `Ref (TR)`. Tested BSB/NIV/ESV/KJV; Share not testable in the preview.
- v117 (2026-12-17): phone bar never scrolls sideways: pen tools wrap to 2 rows (row 1 tools + undo/redo, row 2 colors/sizes/Straight); top bar uses short book names (ABBR moved to core.js, `refShort`) and tighter padding so More stays on row 1 (all 66 books checked at 360 px).
- v116 (2026-12-17): BibleNotes link removed (list, markers, Mine search, read-only panel); leftovers cleared on load. Olive Tree import message points to Sermons → Import…. Self-test 38/38.
- v115 (2026-12-17): sermon pages get Text (marked in the Bible) vs Related verses (links), a Series field, and My Stuff → Sermons → Import… (JSON, skips duplicates).
- v114 (2026-12-17): chapter/verse picker in the book's genre color; key chips look like the tiles; hover (tap on touch) a key to fade the other genres.
- v113 (2026-12-17): Books screen redesigned (user picked mockup C of 4): genre-colored compact tiles with abbreviations and chapter counts, legend, current book outlined. Whole Bible fits on a tablet screen; on a phone 4 per row (scrolls a little).
- v112 (2026-12-17): device modes (Tablet/Phone/Computer, auto + override) replace layouts and the finger/pen switch; phone word snap, two-finger scroll while highlighting, ⋯ More menu; Layout button = quick adjustments; tour per mode; one-time reset of layout settings.
- v111 (2026-12-16): intro tour (`tour.js`): spotlight steps over the real controls, Read/Study/Write tryable on the card, phone mode skips layout-only steps; shows once on new devices, Replay tour button.
- 2026-12-16: wrap-up; status, next steps and the annotation-scheme decision recorded.
- v110 (2026-12-15): color-key schemes (Simple with context, Inductive, SOAP, Topical, Literary); writing space in 5/10 lines, ½/1 page + trim, full width below the text (zone x); margin long-press menu; undo/redo jumps to off-screen change + back button; hold-to-straighten tolerates pen wobble; gap highlights go to the text. Phone eraser: user confirmed working after v110 (cause not pinned down; if it recurs, check whether erased ink comes back via sync union merge).
- v109 (2026-12-15): Color key: "Use the suggested key" button; "Colors in your notes that aren't in your key" scan with recolor (restore point first) or keep.
- v108 (2026-12-15): Color key in Settings → Writing (meaning per color pair, toast on pick); settings search also matches sub-headings; dark-mode pen no longer pale blue.
- v107 (2026-12-14): settings search box; "▶ Read today" on plans opens the due chapters in turn (missed first) with a bottom bar to tick and move on.
- v106 (2026-12-14): plan page: open a plan (Plans tab card or Today heading) for stats, every day past and ahead by month, filters (missed/coming up/done), rename, change start, catch up.
- v105 (2026-12-14): Study tabs restyled (user's picks): Parallel verse cards, Cross-ref cards, Words two-line interlinear with a computed pronunciation line (stressed syllable in capitals, Greek only).
- v104 (2026-12-14): custom reading plan: book grid popup with group quick-picks; pace by total days or chapters a day, the other calculated (plus end date). Hidden Straight/text-size slot collapses everywhere (gap before undo).
- v103 (2026-12-14): floating pen tools 'auto' = side away from the writing hand (ib.hand); Write preset uses it.
- v102 (2026-12-14): one-row bar fixes: round color dots, no empty Straight/text-size slot, refits when the tools change width (ResizeObserver).
- v101 (2026-12-14): Gospels tab shows columns side by side (auto-fit, 150 px min); "All passages" window always opens in its full layout (list + columns), Full screen only hides the rest.
- v100 (2026-12-14): Layout options (layout.js): one-row bar, auto-hide bar, compact Study header, drag-resize Study panel, floating pen tools, fit text to width, density, layout presets (Read/Study/Write/own). Next idea (later): an intro tutorial that walks through customization.
- v99 (2026-12-14): My Stuff Notes kind filter (writing, sticky notes, text boxes, underlines, highlights; ib.stuffKinds; Takeaways/All presets); ink pictures now listed.
- v98 (2026-12-14): Parallel tab shows one row of translation chips (picked ones first) with +N more / Less (ib.parMore).
- v97 (2026-12-14): My Stuff notes show each notebook's own verse text; the Verse text menu lists only your notebooks' translations.
- v96 (2026-12-14): NET Bible offline (Study panel, notebooks, Words search) under its free non-commercial terms; text only, notice shown with it.
- v95 (2026-12-14): PDF marks import removed from the public app (one-off; tool kept in gitignored data/pdf-marks/). v93 redeploy after GitHub Pages served empty files; v94 sw.js refuses empty files.
- v92 (2026-12-13): PDF marks import (`pdf_marks.py` + Settings → Import PDF marks…) for a PDF Bible annotated in Samsung Notes: highlights/underlines/rings matched onto BSB words, handwriting as margin pictures.
- v91 (2026-12-13): Olive Tree import (Settings → Import from Olive Tree…): highlights as strokes on the text lines, notes as sticky notes, tags, ribbons; re-import safe. Tested in the preview with a real export (~590 highlights, 425 notes, 3 s); not yet run on the real devices.
- v90 (2026-12-13): sermon markers moved off the margin into the gap at the text's edge; sermon and sticky-note panel gets Side/Bottom like Study (one shared setting, "Side panels").
- v89 (2026-12-13): close matches in Ink and Mine too (notes, text boxes, sermons); tags and People & places stay exact.
- v88 (2026-12-13): captions under non-obvious icon buttons everywhere (Back, Search, Margin, Full, Straight, Delete, Passages, Context, Full/Sidebar; inline words on small row buttons); phone bar shows captions now. Rule in CLAUDE.md.
- v87 (2026-12-13): search: Words adds ranked close matches ("raise you up on the last day" now finds John 6:39/40/44/54 first); Meaning lifts results that share the key words (John 6:39 from #4 to #1).
- v86 (2026-12-13): Study header: › sits right after the verse; Tag / Compare / Side|Bottom / Full buttons have captions under the icons (`.lbtn`).
- v85 (2026-12-13): highlighter colors evened out (same perceived lightness per color, light and dark; switch in Settings → Writing). Dark blue/red/pink were 3x dimmer than yellow.
- v84 (2026-12-13): Olive Tree-style search: book ranges (named + custom), hits-per-book bars, KJV/WEB/BLB/YLT search, Mine tab (notes, sermons, tags, People & places), recent searches, Show more, ⋯ context, right-click/long-press a word. Boolean operators skipped (user's call).
- v83 (2026-12-13): scribble out has Careful (default: 5 passes over one spot at the start of the stroke, then a line) and Easy (old, anywhere in the stroke) modes, plus Off.
- v82 (2026-12-13): Study panel right/bottom choice (Settings + header swap button); palm guard so a resting hand doesn't open Study from a verse number.
- v81 (2026-12-13): Reading and My Stuff switch between sidebar and full screen (remembered); Reading → Stats tab (BibleTracker-style analytics). Tested in the preview with sample history.
- v80 (2026-12-13): Reading is a full screen (Back, Today/Plans/Progress segmented tabs, centered column, bigger rows, chapter grid and form; books in a grid). Opening a chapter from it closes it; Escape closes it.
- v79: customization (`custom.js`) + underline-marker highlight + "When Scribble opens: today's reading".
- Outside the repo: Start menu "Bible" folder got a Scribble shortcut (icon `icons/icon.ico`); Bible Tracker shortcut to Recycle Bin. TaskbarGroups "Bible" group: Bible Tracker swapped for Scribble. Bible Tracker app itself kept.

## Next steps
- Ask how phone mode (scroll strip width/speed), plan parts and the customization options feel on the real devices.
- On real devices, check: palm guard (no Study pop-ups while writing), Careful scribble-out, long-press word search, evened highlight colors, sermon markers at the text edge.
- If ink search reads real handwriting poorly: consider `trocr-base-handwritten` or better line splitting.
- **Later goal, a polished app for others:** nothing tied to one user (keys only on each device); privacy policy + delete-my-data before others sync; Sign in with Apple needed on iOS if Google sign-in is offered; $0 until it earns money; onboarding; **remove the LXX word study (non-commercial) before any commercial release**; NIV etc. are non-commercial under API.Bible/YouVersion terms too.
- User staying on the free github.io address (no custom domain); switching later strands device-only data (different origin), so sync/export first.
- CCAT user declaration: user chose not to send it. Move `texts/lxxwords/` + `texts/lxxocc/` out of the public repo if CCAT objects or before a public product.

## Decisions & gotchas
- Text size/font are deliberately not customizable: changing them moves the words under existing ink (only possible for Just read).
- Customization and phone settings are per device (localStorage), not synced.
- AI features run on the device (free, offline, private): ink search only (Meaning search removed in v148 at the user's request). No chat API.
- Shared limits: API.Bible Starter 5,000/**month**, max 3 copyrighted Bibles; ESV 5,000/day. Tyndale's NLT API shuts down 2027-01-01 (API.Bible's NLT needs an own key since v149).
- Live translations come through the Cloudflare Worker `scribble-bible`; only API.Bible's NIV/CSB/NKJV are ever stored (30 days at most, offline.js and the worker); ESV text may not be processed by AI (check status codes/verse counts only).
- Ink sits on the BSB (fixed layout, page 1080 wide, saved coordinates layout 2). Never change font/size/margins without bumping `LAYOUT`.
- Finger scrolling is hand-made (`touch-action: none`) so the stylus never pans. Galaxy S Pen's button never reaches the browser, hence the thumb eraser.
- The preview pane may never fire `requestAnimationFrame`, which hides scroll bugs (the Study jump measured 0 until it was replaced with a `setTimeout` version). Stub it before measuring movement.
- Native `confirm/prompt/alert` answer Cancel in the desktop pane: always use `ask()`.
- Nave's refs are KJV-based (a few off by one); Study-panel translations are matched by verse number.
- Commentary data (~234 MB) is gitignored; missing books load live from bible.helloao.org.
- Worker code can't be scripted into Cloudflare's editor: copy `worker/worker.js` to the clipboard (PowerShell `Set-Clipboard`), Ctrl+A / Ctrl+V in the editor, Deploy.
- Testing in the preview: synthetic pen events need `setPointerCapture` stubbed; the preview (mouse) auto-detects Computer; use the `mobile` viewport preset for Phone (it emulates touch) and Settings → Device for Tablet; preview storage can hold test reads (e.g. Romans 8 logged) that make plan tests look done.
- Text pulled from web data can have malformed rows: read the last column, not a fixed index.
- If the preview shows old files, the `scribble` server may have stopped and the service worker is serving its offline copy: `preview_list`, then restart it.
- Search: Boolean operators (AND/OR/NOT) were offered and declined by the user. Close matches use one rule in Words, Ink and Mine.

## Log
- 2026-12-13: v80–v90: full-screen/sidebar Reading + My Stuff, Reading Stats, Study dock choice + palm guard, Careful scribble-out, Olive Tree-style search (ranges, hits per book, other translations, Mine tab, close matches), even highlight colors, button captions, sermon markers at text edge.
- 2026-12-12: v75–v79 (API.Bible slots, plan parts, phone mode, highlight snap, Settings screen, customization); v69–v74 (keys, scribble fix, YouVersion Bibles); v63–v68 footnotes, tags, people & places, original-word search, writing space, pictures; v62 automatic backups; v61 verse picker; v52–v60 trash, lexicon, usage counter, full-screen study, side by side, print, hide margin, LXX words, ink search.
- 2026-12-11: v28–v51 rename to Scribble, icon, notebook sheet, Just read, eraser/scribble out, thumb eraser, wider margin, sync recovery + offline merge; v27 Cloudflare Worker; v25 toolbar icons + reading plans; v22 Firebase sync; v19 lasso; v20 sermon notes + BibleNotes link.
- 2026-12-10: v18 own public repo; v17 dark mode + red letter; v16 original-language texts; v15 synopsis; v13 commentaries + parallels; v10–v12 Words tab; v9 notebooks; v8 Study panel; v7 sticky notes, bookmarks, My Stuff; v6 modules + scrolling; v5 Topics + Meaning search; v1–v4 first versions.
