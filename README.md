# Scribble Study Bible

"Scribble" for short. (Formerly InkBible: on first start the app copies notes from the old `inkbible` database into `scribble`.)

A Bible you can write on with a pen (S Pen), with full-text search. It aims to combine Samsung Notes-style handwriting with Olive Tree-style search. Runs in the browser and works offline once installed.

**Status: test version.** The main question is whether the pen feels good enough on the tablet.

## Using it
- **Pen draws, finger scrolls.** The ruled column is for margin notes. To erase with the S Pen button, double-click it while the pen hovers: that switches to the eraser, and another double-click goes back to the tool you had (Settings → *Writing & touch* can make it a single click). Holding it down while touching doesn't work in Android browsers. On a Galaxy tablet, turn off Air command for the button in the S Pen settings; `pencheck.html` shows what your pen sends.
- **Margin side:** Menu → *Margin side* (left or right). *Keep ink inside its column* (on by default) stops the pen at the line between the margin and the text, so switching sides keeps everything lined up. Ink drawn across the line (with the setting off, or before it existed) can look off after switching.
- **Tools:** ✎ pen, ▮ highlighter (draws under the words; it snaps to a straight line, level when it's close to level, and ⟶ switches it to freehand; on Bible text it also snaps to whole words, which Settings → Writing & touch can turn off), eraser (removes whole strokes; a circle shows where it reaches), T text box, sticky note, colors, three thickness dots (pen and highlighter each remember theirs), ↶ ↷ undo/redo.
- **Straight lines:** draw, then hold the pen still for about half a second: the stroke snaps to a straight line (level if it's nearly level). Keep moving before you lift to place the end.
- **Greek and Hebrew (Study panel → Words):** shows the verse word by word in Hebrew or Greek with transliteration (stressed syllable in capitals), the BSB's English and the Strong's number. Tap a word for its parsing (e.g. verb, aorist, active), how many times it's used, every way the BSB translates it (tap one to filter), and every verse it appears in. On the page, a finger tap on a word looks it up; with the Words tab open, a quick pen or mouse tap on a word does too (a tap anywhere else still draws). Word taps match exact words in BSB notebooks; in other translations the tab shows the verse's words without picking one.
- **Sermons (My Stuff → Sermons):** *New sermon* opens a wide page with title, date, speaker, church, series, **Text** (the passage preached, e.g. `Luke 24:13-53`) and **Related verses** (e.g. `John 3:16; Romans 5:8`), then typed text and handwriting below. A small microphone marker appears beside the Text in your Bible (between the margin and the text); tap it to open the sermon. Related verses are links only. (Older sermons with only passages are marked beside every passage, as before.) **Import…** adds sermons from a `.json` file shaped like `{"sermons": [{"date": "2026-12-13", "church": "…", "speaker": "", "title": "…", "series": "", "text": "Luke 24:13-53", "refs": "Acts 1:8", "notes": "…"}]}`; one with the same date, church and text as a sermon you already have is skipped, so importing twice is safe. Useful for typing up a stack of paper notes (e.g. have an AI read photos of them into that format).
- **Copy or share verses:** tap a verse number, then **⧉ Copy** in the Study panel. Pick the translation (your last choice is remembered; NIV, ESV and the other live Bibles work too) and the last verse, tick *Verse numbers* if you want them, and see the result before you **Copy** it. The result is an editable box: for part of a verse, delete the words you don't need (and add an *a*/*b* to the reference if you like) before you **Copy** or, on a phone, **Share…** it straight to Messages. The text ends with the reference, e.g. `John 3:16-17 (NIV)`.
- **Lasso (L):** circle ink to select it, then drag the dashed box to move it, drag the round corner to resize it, or use the menu above it to recolor, copy or delete it. *To notebook…* moves or copies it to the same chapter in another notebook, with any text boxes, sticky notes and pictures inside the loop (the other actions are for ink only). A loop that runs off the screen carries on if the pen comes back within a second or so. Each change undoes with Ctrl+Z.
- **Dark mode and red letter (Settings ⚙):** *Theme* is Match device, Light or Dark. In dark mode your ink shows in matching colors for a dark page (navy pen → light blue, yellow highlighter → deep gold, same hue); it's stored unchanged, so light mode looks exactly as before. Nothing moves, so ink stays put. *Red letter* turns the red words of Jesus on or off everywhere.
- **Original languages:** two more translations for notebooks and the Parallel tab. *Hebrew/Greek* is the Hebrew OT (Westminster Leningrad Codex, right to left, with vowels and accents) plus the Greek NT (Statistical Restoration). *LXX/Greek* is the Septuagint Greek OT (Brenton's Greek text) plus the same Greek NT. Both are numbered like the BSB, so ink and verse taps line up; the Septuagint was renumbered where it differs (Psalms, Jeremiah's order, Joel, Malachi, Ezra–Nehemiah). About 500 Septuagint verses have no match (its Jeremiah, Proverbs, Exodus 35–40 and 1 Kings are shorter or arranged differently), and the Greek NT leaves out verses not in the earliest manuscripts (e.g. Mark 16:9–20). Headings stay in English.
- **Notebooks (top left, e.g. "BSB ▾"):** each notebook is a translation with its own ink, text boxes and sticky notes. Switch translations there, start a *New read-through* for a clean copy (the old one is kept), rename, or delete one. Other translations show their verses in the BSB's paragraphs and headings. Add more API.Bible translations (NASB, CSB, …) with *Add a translation from API.Bible* (name + Bible ID). Bookmarks, ribbons and history are shared; My Stuff lists and searches every notebook.
- **Text boxes:** pick T, tap, and type. The default is Times New Roman, size 14. While editing, drag "⠿ move" to move a box, "⇔" to change its width, and ✕ to delete it. Empty boxes are removed.
- **Sticky notes:** pick the note tool (next to T) and tap where you want one. A note icon stays on the page; tap it to open a panel where you can type at the top and write below with the same pen, highlighter, eraser and undo. *More space* adds room. Closing an empty note removes it; 🗑 deletes one. Drag the icon to move a note (pen or mouse; with a finger, hold a moment first). The dots at the top of an open note give it one of your highlighter colors. Drag the panel's edge to resize it (with Study open too, also the line between them); double-tap an edge for the default.
- **My Stuff (🔖):** *Bookmarks* and *ribbons* (named reading places you move along, e.g. "Daily reading") show as tabs on the page's edge. Drag one from the list onto a verse, or tap it and then tap the verse. Drag a tab to move it (with a finger on the page, hold it first); *Move here* brings a ribbon to the verse in the middle of the screen. *Notes* lists, verse by verse, everything you've added in every notebook: each marked passage (a picture of your margin writing, and the whole verse with just the words you highlighted or underlined colored in. A highlight that runs into the next verse keeps both verses together as one entry, e.g. *v16–17*. Older highlights are updated automatically a few seconds after the app starts, with a restore point first), text boxes and sticky notes. Verse text is in your active notebook's translation; change it with *Verse text* (online-only translations like the NIV use the BSB there). Search finds your typed text, the **text of verses you marked** ("faith" finds marked verses that say faith), and color names. **Color categories:** tap *Name colors*, then a color, to name it (e.g. yellow = Promises); tap a color to see only what you marked with it. The names also show when you hover the toolbar colors. Handwriting itself isn't read as words. *History* lists chapters you've read. ← Back (top left, or Alt+←) goes back to where you were before a jump.
- **⋯ More (top right):** Reading, My Stuff, Margin, Full screen, Fit width, Add a picture, Layout and Settings (on a phone also Study and New tab).
- **Zoom:** pinch with two fingers, or Ctrl + mouse wheel. ⋯ More → *Fit width* goes back to 100%. One finger scrolls and pans. Menu → *Lock zoom* keeps the page fitted to the screen width. ⋯ More → *Full screen* hides the browser.
- **Scrolling through chapters:** keep scrolling and the next chapter follows.
- **Back / Forward (← →, top left):** step through the places you jumped from, like in a web browser (Alt+← / Alt+→).
- **Tabs:** *New tab* (top bar; under ⋯ More on a phone) keeps as many screens open as you like: other places in the Bible, each with its own notebook and Back / Forward, a sermon page, or a full-screen view (Gospel parallels, side by side, Study, Reading, My Stuff; use **To tab** in the view, or pick it under *New tab*). Each tab remembers whether its Study panel is open. A strip of tabs shows under the top bar once you have two; tap to flip (Alt+1 to Alt+8, Alt+9 for the last one; swipe the strip sideways when it's full; drag a tab to move it, holding it for a moment first when the strip is full), ✕ closes, ＋ adds. In an open sermon, *To tab* gives it its own tab and *To side* puts it back beside the Bible. Tabs stay on that device.
- **View only (phone):** *View* in the top bar turns marking off, so reading can't leave stray highlights: one finger scrolls, the tools are put away, and your marks still show. Tap it again to highlight. The setting is remembered.
- **Go to:** tap the reference (top left), press ← → on a keyboard, or type a reference (`Rom 8`, `Jn 3:16`, `1 cor 13:4`) in the search box.
- **Search:** type and press Enter (recent searches drop down from the box). Open search again after going to a verse and your last results are still there, where you left them. Right-click a word on the page (or long-press it with your finger) to search for it. Results have these tabs:
  - **Words**: verses containing all your words, then *close matches*: verses with most of the important words, best first (pronouns and small words like *you/him*, *on/at* are ignored and word endings loosened, since translations word things differently). `"quotes"` search for a phrase; `word*` matches word endings. The translation menu searches the BSB, BLB, KJV, WEB or YLT (online-only ones like the NIV can't be searched). A bar per book shows where the hits are: tap one to see only that book. ⋯ on a result shows the verses around it; results come 200 at a time (*Show more*).
  - **Topics**: Nave's Topical Bible (5,319 topics). Tap a topic for its headings and reference chips; "show verses" expands the text; "See …" links jump to related topics.
  - **Greek or Hebrew**: type a Greek or Hebrew word (*ἀγάπη*, *חסד*) or a Strong's number (*G26*) to list every verse with it, including the Septuagint.
  - **Ink**: finds words in your own handwriting (margin notes, sticky notes, sermon pages). Turn it on once (a 63 MB handwriting model downloads, then it works offline and on the device only). Writing is read in the background; tap a result to jump there with the line circled.
  - **Mine** (and **Ink**): close matches too, listed after full matches. **Mine**: your sticky notes, text boxes, sermons and tagged verses, plus People & places names (tap one to open it in the Study panel). Commentaries aren't searchable (they load a chapter at a time).
  - The books menu (whole Bible, OT, NT, this book, Law, History, Wisdom, Prophets, Gospels, Gospels & Acts, Paul's letters, Hebrews–Revelation, or *Choose books…* for any range like "Romans–Galatians") applies to Words, Ink and Mine.
- **Study panel:** tap **Study** (top). On a wide screen it sits beside the page; on a narrow one it slides over it. It follows the verse in the middle of the screen, and tapping a verse number on the page focuses that verse (‹ › in the panel step through verses).
  - **Parallel:** the chapter in the translations you pick: BSB, BLB, KJV, WEB, YLT, and the NIV (online). Tap a verse number in the panel to bring the page there.
  - **Commentary:** 19 public-domain commentaries (Matthew Henry, Jamieson-Fausset-Brown, Adam Clarke, John Gill, Barnes, Calvin, Keil & Delitzsch, Tyndale Open Study Notes, Scofield, the Geneva Bible notes, Aquinas's Catena Aurea and more). Tap the name to choose: the ones with a note on your verse come first, with a label, tradition, what each is good for and the note's length, plus a table of which parts of the Bible each covers. Star your favorites (☆) for one-tap buttons at the top; they sync. *About this commentary* gives each one's background: author, tradition and how it's regarded, so you know the perspective. The whole chapter's notes show, with the note for your verse marked. Calvin and Luther comment on several verses at a time; those notes are split by verse, with what they say about the passage as a whole folded at the top (in Calvin's harmony of the Gospels, a note he numbers by another Gospel sits at the verse with the same words, and says so). On this computer they load from `texts/comm/` (made by `build_commentary.py`, ~234 MB, kept out of git); anywhere else, each chapter loads online from bible.helloao.org the first time you open it and then works offline.
  - **Gospels (synopsis, the GospelParallels tool built in):** in Matthew–John, the passage you're reading in every Gospel that tells it, with **shared wording** highlighted (in every Gospel / in some) or **unique wording** (only one Gospel has it). Tap a word to trace it across the accounts. Pick the text: your notebook's translation, any other, or the **Greek** (matched by dictionary form; tap a Greek word for its parsing and a *Word study* link). *Synopsis ⤢* opens the full view in columns: step through all 248 passages (‹ › or arrow keys), pick one by section, or find one (`transfiguration`, `Mark 4:35`). Edit passages in the GospelParallels project's `pericopes.txt`, then run `python build_parallels.py`.
  - **Cross-refs:** related passages for the focus verse (OpenBible.info), most helpful first by reader votes. Tap one to go there; ← Back comes back. Small letters (a, b, c) in the verse show which words each group of references goes with; tap one to jump to its group. While this tab is open the same letters show over the verse on the page (they never move the text or your ink).
  - Each book's texts download the first time you open it, then work offline.
- **YouVersion Bibles (online):** NIV and NASB 1995 (with API.Bible as backup), plus NASB 2020, AMP, NIrV, NIV UK, LSV and the Geneva Bible, through the YouVersion Platform (free, non-commercial). Fetched live and never saved.
- **CSB, NKJV, ESV (online):** they work without a key through the shared key server, whose limits everyone shares (API.Bible 5,000 requests a month, ESV 5,000 a day). For your own limit, get a free key at api.bible and/or api.esv.org and paste it in Settings ⚙ → *Your own Bible keys*; **Check my keys** tests them. Fetched live. The NLT needs an API.Bible key of your own that includes it (the shared plan holds three Bibles; the NIV took its place in January 2027).
- **Word studies in your Bible:** in Study → Words, *Show verses in* picks the English for the list of verses (this page's Bible unless you choose another). Online Bibles load as you scroll; the word-by-word line, the counts and the translations of a word come from the KJV when you pick it (or read it), and from the BSB otherwise: those two are matched word by word to the Hebrew and Greek. KJV words with no match in the text shown have a dashed box.
- **Hide translations you never use:** Settings ⚙ → *Bibles & keys* → *Bibles to show*. Hidden ones leave every list on all your synced devices; notebooks already made in them still open.
- **Offline commentaries:** Settings ⚙ → *Bibles & keys* → *Commentaries offline* → **Download** (1 to 47 MB each, kept at about a third of that; your favorites come first and have one button for all). They don't expire.
- **Offline NIV, CSB and NKJV:** Settings ⚙ → *Bibles & keys* → *Read offline* → **Download** (about 12 MB each, per device). Scribble renews a copy when you open it online, from day 23; 30 days after API.Bible sent the text it is removed until you reconnect, which is API.Bible's rule. The downloaded NIV is API.Bible's; YouVersion's Bibles (NASB, AMP...) and the ESV don't allow downloads.
- **Study extras:** footnotes for the BSB and the online translations (dot on the verse number; tap it to read the note on the page; passages in a note open in Cross-refs; notes about wording are also in Parallel, for the Bibles picked there, and reference notes in Cross-refs); People & places tab (family, dates, maps, Easton's); tags (Study panel # button or #hashtags in notes; My Stuff → Tags, where they sit in groups and subgroups you can rename, reorder, merge or delete; *Edit groups → Load a sorting file…* files many verses at once); pictures in the margin (⋯ More → Add a picture, or paste; move/resize with the Lasso); *+ Writing space* at the end of a chapter for more lined paper.
- **Backup:** automatic. Every day you use Scribble, a copy of your notes is kept on the device (last week, then weekly and monthly for six months); Settings ⚙ → *Restore from a daily copy* rolls back (and can be undone). On a computer, *Choose folder…* writes a dated backup file there daily: pick a OneDrive/Google Drive folder. Phones and tablets get a reminder every two weeks to download one. *Export my notes* makes a file any time; *Import notes…* restores any backup file on any device.
- **Coming from Olive Tree:** in Olive Tree, export your notes (a `.csv` file), then Settings ⚙ → *Backups & files* → *Import from Olive Tree…*. Highlights become real highlighter strokes on the BSB text in the nearest color (erase or move them like your own); notes, devotionals and questions become sticky notes beside their verse (a highlight you titled gets one too); tags become verse tags; book ribbons become ribbons. Reading logs and church services are left out (use BibleTracker and the BibleNotes link). Everything goes into the main notebook. Importing the same file again only adds what's new, and a restore point is saved first, so *Restore from a daily copy* can undo it.
- **Hide the margin:** the page-and-column button (top, next to ⛶) hides the notes margin so the text fills the screen; margin ink stays saved.
- **Print or save as PDF:** Settings ⚙ → *Print or save as PDF…* (or Ctrl+P). Pick chapters of the current book (up to 40), optionally list sticky notes after each chapter, then choose a printer or *Save as PDF*. Always printed in light colors.
- **Side by side:** Study panel → ⇆ (or ⇆ beside a cross-reference) compares two passages, or one passage in two translations. Type a passage in either box (e.g. *Galatians 2:15-21*), use ‹ › for chapters, tap verse numbers to mark them, ⇄ Swap, *Open on page*. Stacks top and bottom on a phone.
- **Trash:** deleted notebooks, sermons, sticky notes and reading plans stay in My Stuff → Trash for 30 days (this device only). Tap Restore to bring one back.
- **Self-test:** Settings ⚙ → *Run self-test* (or open `test.html`). Read-only checks of start-up, offline files, sync merging, scribble-out and layout. Run it after changing the code; add checks in `js/selftest.js`.
- Help is also in the app: Settings ⚙ → Help.

## Make it yours (Settings)

Paper color (warm, white, gray, sepia; each has a dark version), margin ruling (lines, grid, dots or blank), highlighter strength and an *underline marker* style, red-letter color, left- or right-handed (moves the thumb eraser and scroll strip), which buttons sit in the top bar and which stay in ⋯ More (*Pick buttons…*, or ⋯ More → *Choose buttons…*), and whether Scribble opens where you left off or at today's reading. All of these are per device and none of them move your ink.

**Layout** (Settings → Device & layout, and the top bar's *Layout* button): one-row top bar (labels hidden; wraps if it still doesn't fit), hide the top bar while you scroll down the page, pen tools in the top bar or docked in a full-height pane beside the page ("away from my writing hand" follows Settings → Writing & touch → handedness; ⋯ folds it to a thin strip; Search, Reading and My stuff hide it while open on its side), *fit text to width* when the margin is hidden, a compact Study header, drag the Study panel's edge to resize it (double-tap the edge for the default), and Comfortable/Compact density for panel lists. The top bar's *Layout* button has the main ones as a quick menu.

**Starting layouts** (Settings → Device & layout): *Simple* or *Study* for a tablet or computer, and one for a phone, each with a small drawing of the screen. Tapping one lists what it will change (buttons, where the pen tools sit, Study, the margin); *Use this layout* applies it and *Undo* puts everything back. Change anything afterward. *Save my layout* keeps your screen as it is now under a name, as a card in the same row; tap it to use it, update it, rename it or delete it. Saved layouts sync, so your other devices can use them too (a layout made on another kind of device is under *Different device…*). The same section has the device choice, *Pick buttons…* (with each button's icon) and the screen options.

**First time on a device:** Scribble starts with just the basics. The other writing tools are in ⋯ More, where *Show all tools* puts them in the top bar; a phone opens in *View* (one finger scrolls, nothing gets marked) with the notes margin hidden. Devices that have used Scribble before don't change.

**Tours:** a new device gets a one-minute tour of the basics the first time Scribble opens (go to a passage, write or highlight, search, Study, tags, keeping notes safe), with steps for the device mode in use. Its last card offers a second tour of the options above. Both are in Settings → Help & about: *Tour: how to use it* and *Tour: set up my screen*.

**Feedback and privacy:** Settings → Help & about → *Send feedback* sends a message with the app version and kind of device to the key server (reading the messages: `worker/README.md`). *Privacy* (`privacy.html`) says what is saved, where, and how to delete it; keep it true when adding a service or saving something new.

## Tablet, phone or computer

Scribble sets itself up for the device it's on (Settings → *Device & layout* → *Device* to change it; Automatic picks Computer for a mouse or touchpad, Phone for a small touch screen, Tablet otherwise). Ink, highlights and typed notes sync and show on every device.

- **Tablet** (the main one): every tool. The pen writes, your finger scrolls and pinches.
- **Phone:** no pen. Your finger highlights; with the straight highlighter, highlights snap to the line and to whole words (Settings → Writing & touch). Scroll with the strip at the side of the page (Settings → *Scroll strip* picks the side) or drag with two fingers. Study, Reading, My Stuff, margin, full screen, Layout and Settings are under **⋯ More**; the tools sit in their own row.
- **Colors look different in Samsung Internet?** In dark mode that browser can recolor every page its own way. Open its Settings → *Labs* and turn on *Use website dark theme* (in some versions: *Webpage view* → *Dark mode*, turn off *Force Dark mode for web content*). Scribble also asks browsers to leave its colors alone, but Samsung Internet may ignore that. `colorcheck.html` shows what a browser does to known colors.
- **Two tablets, different line widths?** Pens report pressure differently. Settings → *Writing & touch* → *Match my pens*: on the tablet that looks right, tap *Use this pen as the model* and write the line; on the other (same account), tap *Match this pen* and write it again. *Pen thickness* fine-tunes one tablet. New writing only; old ink stays as it is.
- **Computer:** no pen. Type notes with the **T** text box (pick it, click in the margin). The Study panel opens beside the page (close it and it stays closed).

## Reading plans and tracker

The **Reading** button (calendar icon) has three tabs:
- **Today:** your streak, today's chapters for each plan (with any days you're behind and a button to move the plan so the next unread day is today), *Continue reading*, and what you've read today. Tick a chapter to log it, untick to undo.
- **Plans:** start a plan. *Bible in a year*, *Chronological* (our own approximate order of events and writing, not a published plan), *Old and New Testament each day* (three streams: Genesis–Esther, Job–Malachi, Matthew–Revelation), *Custom* (whole Bible, OT, NT, Gospels, Paul's letters, Psalms and Proverbs, or books you pick; by number of days or chapters a day), or *From a topic*. Topic plans combine Nave's Topical Bible with a word search of the BSB, at most a few chapters per book, in Bible order. They're a starting point, not a curated study: short topics ("prayer", "forgiveness") work best.
- **Slower than a chapter a day:** set *Chapters a day* under 1 (0.5 = half a chapter a day) or more days than chapters; chapters are split into parts at verse breaks. Ticking the last part of a chapter logs the whole chapter.
- **Stats:** streak and best streak, chapters logged, this year, days read and chapters a day over the last 30 days, a read-through table (Old/New Testament/whole Bible for read 1, 2, 3…), chapters per week, month or year, a 6-month calendar, when you'd finish at your current pace, and books by how long since you read them (tap one to open it).
- **Full screen or sidebar:** the ⛶ / ◧ button at the top switches Reading (and My Stuff) between full screen and a sidebar beside the page.
- **Progress:** each read-through (whole Bible, OT, NT) and every book; tap a book for a chapter grid shaded by how often you've read each chapter, and tap chapters to log them (pick a date to log past reading). At the bottom, import a BibleTracker backup (*Export backup* in BibleTracker).

A small bar asks whether you finished a chapter once you've scrolled nearly all the way past it after spending a fair share of its reading time on it (about 40% of the time at 250 words a minute, between 15 seconds and 2 minutes). Turn this off in Settings. Plans and the log sync with your account.

## Running it
- **Online:** https://justinsprangers.github.io/ScribbleStudyBible/ (GitHub Pages, from this repo's `main` branch).
- **On a phone or tablet:** open that link in Chrome (Android) or Safari (iPhone/iPad), then *Add to Home screen* (Chrome menu ⋮, or Safari's Share button). It then opens like an app and works offline. Sign in (Settings ⚙ → Account and sync) with the same Google account on each device to keep your notes in step.
- **Updates:** after a new version is pushed, reopen the app; it picks up the new version on the next load.
- **On the PC (local):** run `python -m http.server 8820` in this folder and open http://localhost:8820.

## Test site
New versions can go to https://justinsprangers.github.io/ScribbleStudyBible-test/ first, and to the real site once they've been tried.

- **It can't touch real notes.** It keeps its own notes, settings and offline files, sync and the daily backup folder are off, and it says TEST in the top bar (orange icon when installed).
- **Tap TEST** to copy your real notes there (from the real Scribble in the same browser) or to start over as a new user. Nothing is copied back.
- **Two things are shared:** Bible downloads count toward the same monthly API.Bible limit, and feedback goes to the same place (marked TEST SITE).

To publish:
1. Commit, then run `python publish_test.py`. That updates only the test site.
2. Try it on your devices.
3. When it's good, push as usual (GitHub Desktop → Push origin). That updates the real site.

First-time setup, once:
1. On github.com, create a **public**, empty repository named `ScribbleStudyBible-test` (no README or license).
2. Run `python publish_test.py`.
3. In the new repository: Settings → Pages → Branch: `main`, folder `/ (root)` → Save.

## Sync (Firebase)

Sign-in and sync use a free Firebase project (`scribble-study-bible`, Spark plan, no card). Its web config is in `js/firebase-config.js`; that config is public by design. What keeps each person's notes private is the Firestore rules below. Paste them in the Firebase console → Firestore Database → **Rules** → **Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/docs/{key} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

- Each record (a chapter's ink, `_marks`, `_notebooks`, a sermon) is one document at `users/<uid>/docs/<key>`. A record changed on two devices before they synced is merged item by item; if both changed the same item, the app asks which to keep (⇄ in the top bar). Reading plans and other settings: the newest change wins. The API.Bible key doesn't sync.
- Sign-in: Firebase console → Authentication → Sign-in method → Google. The site's domain must be listed under Authentication → Settings → **Authorized domains** (`localhost` is there by default).
- Free limits (not re-checked; confirm at firebase.google.com/pricing): 1 GiB stored, 50k reads and 20k writes a day. One person's notes are far below this.

## Rebuilding the Bible text
`python build.py` regenerates `bible.js` from the BSB USFM files in `../BiblePDF/data/bsb_usfm/`. Run it only if those files change.

## Rebuilding topics and study texts
- These need the data the sibling projects download (`../GospelParallels/data/`, or run its `fetch_data.py`; `../BiblePDF/data/`), so they're for rebuilding on the PC, not needed to use the app:
```
python build_texts.py        # texts/<translation>, texts/xref (parallel translations and cross-references)
python build_words.py        # texts/words + texts/strongs from ../GospelParallels/data/bsb_tables.xlsx
python build_kjv_words.py    # texts/wordsk + texts/strongsk, the KJV's word study (after build_texts and build_words, under a minute)
python build_xref_phrases.py # texts/xrefp (the letters; after build_texts and build_words, about 1.5 minutes; needs data/tsk, see the script)
python build_original.py     # texts/heb, texts/lxx, texts/grknt (after build_words.py; downloads once into data/)
python build_parallels.py    # texts/parallels.json from ../GospelParallels/pericopes.txt
python build_commentary.py --index   # only texts/commx (who comments on what; in the repo), from texts/comm
python build_commentary.py   # texts/comm (one 240 MB download; ~234 MB, optional and not in the repo: without it commentaries load online)
```
- `python build_topics.py` makes `topics.js` from Nave's (it downloads the CSV into `data/` the first time).

## How the ink stays put
The page is always laid out 1000 px wide and then scaled (fit plus zoom), so line breaks don't change with screen size, rotation, or zoom. Ink is drawn as smoothed vector paths inside the page, so it scrolls and zooms exactly with the text. Each stroke also stores the verse it was written beside. If the text ever lays out differently (for example, another device with a different font), strokes move up or down with their verse.

## NIV rules (API.Bible, updated 2027-01-01)
- Non-commercial only. The text must not be altered, and a cache must be refreshed at least every 30 days. The NIV, CSB and NKJV from API.Bible are cached on the key server for 29 days and shared by everyone (`worker/README.md`).
- Web apps must report views through FUMS (the app does this), show the copyright notice next to the text, and link to api.bible.
- The free plan allows 5,000 calls a month; online, the NIV comes from YouVersion first, so it only uses them for downloads and as a backup.
- The shared plan's three Bibles are the NIV (`78a9f6124f344018-01`), CSB and NKJV. To change one: API.Bible dashboard → Plan → Edit Plan, then `OFFLINE` in `js/offline.js` and `BIBLES` in `worker/worker.js`.
- Biblica's license has a "no AI features" clause; written permission for Ink search (on the device, never sees Bible text) is being asked for.
- Never put the API key in the code or in a public repo.

## Credits
- Page fonts: [Noto Serif](https://fonts.google.com/noto/specimen/Noto+Serif) and [Roboto](https://fonts.google.com/specimen/Roboto), both SIL Open Font License 1.1 (`fonts/OFL-*.txt`). Bundled so the text wraps the same on every device.
- Toolbar icons (highlighter, My stuff, Study, Settings): [Tabler Icons](https://tabler.io/icons) (MIT).
- Text: Berean Standard Bible, public domain (bereanbible.com).
- Parallel: Berean Literal Bible (public domain, literalbible.com); King James Version, World English Bible, Young's Literal Translation (public domain, eBible.org).
- NET: Scripture quoted from the [NET](https://netbible.org) Bible® https://netbible.com copyright ©1996, 2019 used with permission from Biblical Studies Press, L.L.C. All rights reserved. Text only (no translators' notes), from [eBible.org](https://ebible.org/engnet/), used under the NET's free non-commercial terms ([netbible.com/copyright](https://netbible.com/copyright/)).
- Commentaries: public-domain works via the [Free Use Bible API](https://bible.helloao.org) (many from [CrossWire SWORD](https://www.crosswire.org) modules); Tyndale Open Study Notes © Tyndale House Publishers, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Original languages: Westminster Leningrad Codex (public domain, via the Berean tables); Brenton's Septuagint Greek text (public domain) via [eBible.org](https://ebible.org/Scriptures/details.php?id=grcbrent) and the Free Use Bible API; Statistical Restoration Greek NT © [Center for New Testament Restoration](https://greekcntr.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Ink search (handwriting recognition): Microsoft's TrOCR small handwritten model ([Xenova/trocr-small-handwritten](https://huggingface.co/Xenova/trocr-small-handwritten), MIT), run on the device with Transformers.js.
- People & places (Study panel): [Theographic Bible Metadata](https://github.com/robertrouse/theographic-bible-metadata) by Robert Rouse (CC BY-SA 4.0; see `texts/dict/LICENSE.md`), with Easton's Bible Dictionary (public domain) and OpenBible.info coordinates; maps © OpenStreetMap contributors. Rebuild with `build_dictionary.py`.
- Septuagint word study (Words tab, Hebrew | Greek (LXX) switch): Eliran Wong, [LXX-Rahlfs-1935](https://github.com/eliranwong/LXX-Rahlfs-1935) (CC BY-NC-SA 4.0), from the CATSS/CCAT morphological LXX (University of Pennsylvania), Strong's numbers from the Open Scriptures Septuagint Project. **Non-commercial only**; see `texts/lxxwords/LICENSE.md`. Rebuild with `build_lxx_words.py`.
- Word definitions: STEPBible's Translators Brief lexicons TBESG (based on Abbott-Smith) and TBESH (based on BDB), [STEPBible.org](https://www.stepbible.org) / Tyndale House Cambridge, [CC BY 4.0](https://github.com/STEPBible/STEPBible-Data). Rebuild `texts/lex/` with `build_lexicon.py`.
- Cross-references: [OpenBible.info](https://www.openbible.info/labs/cross-references/) (CC BY). The words each one goes with: the *Treasury of Scripture Knowledge* (public domain), from the [SWORD Project](https://crosswire.org/sword/).
- Topics: Nave's Topical Bible (public domain), structured by Brady Stephenson, [BibleData](https://github.com/BradyStephenson/bible-data) (CC BY 4.0).
