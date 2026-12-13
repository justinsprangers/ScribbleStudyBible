"""Read the handwriting and highlights from an annotated Bible PDF and write a "Scribble marks" file that
Scribble imports (Settings > Backups & files > Import marks...). Everything lands on the BSB text in the
main notebook.

Made for a PDF Bible annotated in a note app that flattens its ink into one transparent full-page image
per page on export (Samsung Notes does this). The page text must be real text with verse numbers as
"chapter:verse" tokens in a bold font and the book name in the running header ("GENESIS 20:17"), as in
the NET Bible PDF this was written for. Other layouts need the parsing in `page_words` adjusted.

What becomes what:
  half-transparent ink over words (highlighter)  -> highlights on the same words in the BSB
  a pen line under words                         -> an underline under the same words
  a pen loop around words                        -> a ring around the same words
  pen ink in the margins (notes, arrows)         -> a picture of that ink in Scribble's margin, beside its verse
Words are matched by aligning the marked NET words with the BSB verse (same verse number); when the
wording is too different the mark covers the same share of the BSB verse instead (reported as "approx").

Run:  python pdf_marks.py "C:/path/Bible.pdf"   [--pages 40-90] [--preview DIR]
Writes "<pdf name> - Scribble marks.json" next to the PDF (your notes: keep it out of this repo).
--preview DIR also saves a PNG per page with what was found drawn on it, for checking.
Needs:  pip install pymupdf numpy scipy pillow
"""
import argparse
import base64
import html
import io
import json
import re
import sys
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = Path(__file__).parent
WORD = re.compile(r"[^\W_]+(?:['\u2019][^\W_]+)*")
VREF = re.compile(r"^(\d+):(\d+)$")

# Book names as printed in running headers -> bible.js codes.
NAMES = {"GENESIS": "GEN", "EXODUS": "EXO", "LEVITICUS": "LEV", "NUMBERS": "NUM", "DEUTERONOMY": "DEU", "JOSHUA": "JOS",
         "JUDGES": "JDG", "RUTH": "RUT", "1 SAMUEL": "1SA", "2 SAMUEL": "2SA", "1 KINGS": "1KI", "2 KINGS": "2KI",
         "1 CHRONICLES": "1CH", "2 CHRONICLES": "2CH", "EZRA": "EZR", "NEHEMIAH": "NEH", "ESTHER": "EST", "JOB": "JOB",
         "PSALMS": "PSA", "PSALM": "PSA", "PROVERBS": "PRO", "ECCLESIASTES": "ECC", "SONG OF SONGS": "SNG", "SONG OF SOLOMON": "SNG",
         "ISAIAH": "ISA", "JEREMIAH": "JER", "LAMENTATIONS": "LAM", "EZEKIEL": "EZK", "DANIEL": "DAN", "HOSEA": "HOS",
         "JOEL": "JOL", "AMOS": "AMO", "OBADIAH": "OBA", "JONAH": "JON", "MICAH": "MIC", "NAHUM": "NAM", "HABAKKUK": "HAB",
         "ZEPHANIAH": "ZEP", "HAGGAI": "HAG", "ZECHARIAH": "ZEC", "MALACHI": "MAL", "MATTHEW": "MAT", "MARK": "MRK",
         "LUKE": "LUK", "JOHN": "JHN", "ACTS": "ACT", "ROMANS": "ROM", "1 CORINTHIANS": "1CO", "2 CORINTHIANS": "2CO",
         "GALATIANS": "GAL", "EPHESIANS": "EPH", "PHILIPPIANS": "PHP", "COLOSSIANS": "COL", "1 THESSALONIANS": "1TH",
         "2 THESSALONIANS": "2TH", "1 TIMOTHY": "1TI", "2 TIMOTHY": "2TI", "TITUS": "TIT", "PHILEMON": "PHM",
         "HEBREWS": "HEB", "JAMES": "JAS", "1 PETER": "1PE", "2 PETER": "2PE", "1 JOHN": "1JN", "2 JOHN": "2JN",
         "3 JOHN": "3JN", "JUDE": "JUD", "REVELATION": "REV"}
# Scribble's default palette (core.js DEFAULT_PEN / DEFAULT_HL): ink gets the nearest one.
PEN = ["#1f2a44", "#c0392b", "#1e6fd9", "#2e8b57", "#d6336c"]
HL = ["#ffe15a", "#ff9e9e", "#9bd9ff", "#a6eb98", "#ffb0cf"]
# What the PDF's ink colors look like (pure-ish hues) for matching.
PEN_REF = [(30, 30, 30), (224, 32, 32), (0, 64, 224), (32, 160, 64), (224, 32, 160)]
HL_REF = [(224, 192, 32), (240, 96, 96), (64, 160, 240), (64, 224, 128), (240, 120, 200)]
TOP, BOTTOM = 50, 735            # running header / footer band (points)


def nearest(rgb, refs):
    return int(np.argmin([sum((a - b) ** 2 for a, b in zip(rgb, r)) for r in refs]))


# ---------------------------------------------------------------- BSB words per verse (bible.js)
def load_bsb():
    t = (HERE / "bible.js").read_text(encoding="utf-8")
    books = json.loads(t[t.index("{"):t.rindex("}") + 1])["books"]
    out = {}
    for bk in books:
        for ci, blocks in enumerate(bk["ch"]):
            verses, cur = {}, None
            for kind, h in blocks:
                if kind == "h":
                    continue
                for part in re.split(r'(<sup data-v="\d+">\d+</sup>)', h):
                    m = re.match(r'<sup data-v="(\d+)">', part)
                    if m:
                        cur = int(m.group(1)); verses.setdefault(cur, []); continue
                    if cur is None:
                        continue
                    verses[cur] += WORD.findall(html.unescape(re.sub(r"<[^>]+>", "", part)))
            out[(bk["code"], ci + 1)] = verses
    return out


# ---------------------------------------------------------------- the PDF page: words with verse refs
def page_words(page):
    """Words in reading order: dicts {t, box (x0,y0,x1,y1), c, v, i (index in verse)}, and the book code."""
    d = page.get_text("rawdict")
    header = " ".join(s["text"] if "text" in s else "".join(ch["c"] for ch in s["chars"])
                      for b in d["blocks"] for l in b.get("lines", []) for s in l["spans"]
                      if l["bbox"][1] < TOP).upper()
    book = None
    for name in sorted(NAMES, key=len, reverse=True):
        m = re.search(r"(?:^|\s)" + re.escape(name) + r"\s+(\d+):(\d+)", header)
        if m:
            book, c0, v0 = NAMES[name], int(m.group(1)), int(m.group(2)); break
    if not book:
        return None, []
    words, cur, buf = [], [c0, v0], []

    def flush():
        if buf:
            t = "".join(ch["c"] for ch in buf)
            for m in WORD.finditer(t):
                cs = buf[m.start():m.end()]
                box = (min(ch["bbox"][0] for ch in cs), min(ch["bbox"][1] for ch in cs), max(ch["bbox"][2] for ch in cs), max(ch["bbox"][3] for ch in cs))
                words.append({"t": m.group(0), "box": box, "c": cur[0], "v": cur[1]})
            buf.clear()

    for b in d["blocks"]:
        for l in b.get("lines", []):
            if l["bbox"][1] < TOP or l["bbox"][1] > BOTTOM:
                continue
            for s in l["spans"]:
                txt = "".join(ch["c"] for ch in s["chars"]).strip()
                bold = s["flags"] & 16
                if bold and VREF.match(txt):                 # verse number "21:3"
                    flush(); c, v = map(int, VREF.match(txt).groups()); cur[:] = [c, v]; continue
                if bold or (s["flags"] & 2 and s["size"] < 9.5 and not words):   # headings
                    flush(); continue
                for ch in s["chars"]:
                    if ch["c"].isspace():
                        flush()
                    else:
                        buf.append(ch)
            flush()                                          # a line end ends a word (hyphenated words split; fine)
    idx = {}
    for w in words:
        k = (w["c"], w["v"]); w["i"] = idx.get(k, 0); idx[k] = w["i"] + 1
    return book, words


# ---------------------------------------------------------------- ink
def ink_layer(doc, page):
    for im in page.get_images(full=True):
        xref, smask, w, h = im[0], im[1], im[2], im[3]
        if w > 1000 and smask:
            rects = page.get_image_rects(xref)
            if not rects or rects[0].width < page.rect.width * 0.9:
                continue
            base, mask = pymupdf.Pixmap(doc, xref), pymupdf.Pixmap(doc, smask)
            rgb = np.frombuffer(base.samples, np.uint8).reshape(base.h, base.w, base.n)[:, :, :3]
            a = np.frombuffer(mask.samples, np.uint8).reshape(mask.h, mask.w)
            return rgb, a, base.w / page.rect.width
    return None


def components(rgb, a, sc):
    """Connected ink pieces: dicts {kind 'hl'|'pen', col (palette index), box in points, mask slice data}."""
    ink = a > 40
    lab, n = ndimage.label(ndimage.binary_dilation(ink, iterations=2))
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        if sl is None:
            continue
        m = (lab[sl] == i) & ink[sl]
        core = m & (a[sl] > 70)
        if core.sum() < 25:
            continue
        al = np.median(a[sl][core])
        col = tuple(int(x) for x in np.median(rgb[sl][core], axis=0))
        kind = "hl" if al < 175 else "pen"
        box = (sl[1].start / sc, sl[0].start / sc, sl[1].stop / sc, sl[0].stop / sc)
        out.append({"kind": kind, "col": nearest(col, HL_REF if kind == "hl" else PEN_REF), "box": box, "sl": sl, "m": m, "n": int(core.sum())})
    return out


def coverage(comp, wbox, sc):
    """Share of a word's box that the component's ink covers."""
    sl, m = comp["sl"], comp["m"]
    x0, y0, x1, y1 = (int(wbox[0] * sc) - sl[1].start, int(wbox[1] * sc) - sl[0].start, int(wbox[2] * sc) - sl[1].start, int(wbox[3] * sc) - sl[0].start)
    X0, Y0, X1, Y1 = max(0, x0), max(0, y0), min(m.shape[1], x1), min(m.shape[0], y1)
    if X1 <= X0 or Y1 <= Y0:
        return 0.0
    return m[Y0:Y1, X0:X1].sum() / max(1, (x1 - x0) * (y1 - y0))


def shape(comp):
    """Average number of separate ink runs down each column (1 = a line, 2 = a loop, more = writing)."""
    m = comp["m"]
    cols = m.any(axis=0)
    if not cols.any():
        return 9
    starts = (m[1:] & ~m[:-1]).sum(axis=0) + m[0]
    return float(starts[cols].mean())


def band(comp, wbox, y0, y1, sc):
    """Share of a word's columns (its x range) that have ink between page y0 and y1."""
    sl, m = comp["sl"], comp["m"]
    X0, X1 = max(0, int(wbox[0] * sc) - sl[1].start), min(m.shape[1], int(wbox[2] * sc) - sl[1].start)
    Y0, Y1 = max(0, int(y0 * sc) - sl[0].start), min(m.shape[0], int(y1 * sc) - sl[0].start)
    if X1 <= X0 or Y1 <= Y0:
        return 0.0
    return m[Y0:Y1, X0:X1].any(axis=0).sum() / max(1, int(wbox[2] * sc) - int(wbox[0] * sc))


def runs(ws):
    """Split marked words into runs of neighbors within one verse."""
    ws = sorted(ws, key=lambda w: (w["c"], w["v"], w["i"]))
    out = []
    for w in ws:
        if out and out[-1][-1]["c"] == w["c"] and out[-1][-1]["v"] == w["v"] and w["i"] - out[-1][-1]["i"] <= 2:
            out[-1].append(w)
        else:
            out.append([w])
    return out


# ---------------------------------------------------------------- NET words -> BSB words
norm = lambda s: s.lower().replace("\u2019", "'")


def same(a, b):
    a, b = norm(a), norm(b)
    return a == b or (len(a) > 4 and len(b) > 4 and a[:5] == b[:5])


def align(marked, verse_net, bsb):
    """BSB word range [w0, w1] for the marked NET words, and whether it was matched ('ok') or estimated ('approx')."""
    if not bsb:
        return None
    q = [w["t"] for w in marked]
    # Smith-Waterman: match +2, mismatch -1, gap -1. Ties go to the spot nearest the same share of the verse.
    n, m = len(q), len(bsb)
    H = np.zeros((n + 1, m + 1)); best, at = 0, None
    want = (marked[0]["i"] / max(1, verse_net)) * m
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            H[i, j] = max(0, H[i - 1, j - 1] + (2 if same(q[i - 1], bsb[j - 1]) else -1), H[i - 1, j] - 1, H[i, j - 1] - 1)
            if H[i, j] > best or (H[i, j] == best and best and at and abs(j - want) < abs(at[1] - want)):
                best, at = H[i, j], (i, j)
    if at and best >= max(2, n):                  # about half the marked words (or the one word) found
        i, j = at; j1 = j - 1
        while i > 0 and j > 0 and H[i, j] > 0:
            d, u, l = H[i - 1, j - 1], H[i - 1, j], H[i, j - 1]
            if H[i, j] == d + (2 if same(q[i - 1], bsb[j - 1]) else -1):
                i, j = i - 1, j - 1
            elif H[i, j] == u - 1:
                i -= 1
            else:
                j -= 1
        return [j, j1], "ok"
    a = marked[0]["i"] / max(1, verse_net); b = (marked[-1]["i"] + 1) / max(1, verse_net)
    w0 = min(m - 1, int(a * m)); w1 = max(w0, min(m - 1, int(round(b * m)) - 1))
    return [w0, w1], "approx"


# ---------------------------------------------------------------- one page
def page_marks(doc, page, bsb, stats, preview=None):
    book, words = page_words(page)
    layer = ink_layer(doc, page)
    if not book or not words or layer is None:
        return [], []
    rgb, a, sc = layer
    comps = components(rgb, a, sc)
    tx0 = min(w["box"][0] for w in words); tx1 = max(w["box"][2] for w in words)
    vlen = {}
    for w in words:
        vlen[(w["c"], w["v"])] = vlen.get((w["c"], w["v"]), 0) + 1
    marks, pics, margin = [], [], []
    hl_words = {}
    for cp in comps:
        x0, y0, x1, y1 = cp["box"]
        if y1 < TOP or y0 > BOTTOM:
            continue
        inside = [w for w in words if not (w["box"][2] < x0 or w["box"][0] > x1 or w["box"][3] + 12 < y0 or w["box"][1] - 7 > y1)]
        if cp["kind"] == "hl":
            for w in inside:
                if coverage(cp, w["box"], sc) > 0.3:
                    hl_words.setdefault(cp["col"], []).append(w)
            continue
        # Pen. A clean line (one stroke per column, long and flat) under words = underline; a loop (two strokes
        # per column) around words = ring. Anything else (writing, arrows, stars) becomes a picture.
        r_mean, h = shape(cp), y1 - y0
        flat = r_mean <= 1.3 and h <= 14 and (x1 - x0) >= max(3 * h, 12)
        loop = 1.5 <= r_mean <= 2.6 and h <= 40
        under, ring = [], []
        if flat:
            under = [w for w in inside if band(cp, w["box"], w["box"][3] - 3, w["box"][3] + 12, sc) >= 0.45]
        elif loop:
            ring = [w for w in inside if x0 - 2 <= (w["box"][0] + w["box"][2]) / 2 <= x1 + 2 and y0 - 2 <= (w["box"][1] + w["box"][3]) / 2 <= y1 + 2]
        for kind, ws in (("ul", under), ("ring", ring)):
            for r in runs(ws):
                marks.append((kind, cp["col"], r))
        if not (under or ring):
            margin.append(cp)
    for col, ws in hl_words.items():
        for r in runs(ws):
            marks.append(("hl", col, r))

    items = []
    for kind, col, r in marks:
        c, v = r[0]["c"], r[0]["v"]
        rng = align(r, vlen[(c, v)], bsb.get((book, c), {}).get(v))
        if not rng:
            stats["nobsb"].append(f"{book} {c}:{v}"); continue
        stats[rng[1]] += 1
        items.append({"k": kind, "b": book, "c": c, "v": v, "w": rng[0], "col": (HL if kind == "hl" else PEN)[col],
                      "net": " ".join(w["t"] for w in r), "m": rng[1]})

    # Pieces of one mark (a pen lifted mid-underline) come out as overlapping items: join them.
    items.sort(key=lambda i: (i["k"], i["col"], i["c"], i["v"], i["w"][0]))
    joined = []
    for i in items:
        j = joined[-1] if joined else None
        if j and (j["k"], j["col"], j["c"], j["v"]) == (i["k"], i["col"], i["c"], i["v"]) and i["w"][0] <= j["w"][1] + 1:
            j["w"][1] = max(j["w"][1], i["w"][1]); j["net"] += " " + i["net"]
        else:
            joined.append(i)
    items = joined

    # Writing and other pen ink: group pieces near each other, crop each group as a transparent picture.
    # A note's words and lines (up to ~2 lines apart, a few words across) are one picture: merge until stable.
    groups = [{"box": cp["box"], "n": cp["n"], "parts": [cp]} for cp in margin]
    near = lambda A, B: A[1] < B[3] + 20 and A[3] > B[1] - 20 and A[0] < B[2] + 45 and A[2] > B[0] - 45
    merged = True
    while merged:
        merged = False
        for i in range(len(groups)):
            for j in range(i + 1, len(groups)):
                A, B = groups[i], groups[j]
                if near(A["box"], B["box"]):
                    A["box"] = (min(A["box"][0], B["box"][0]), min(A["box"][1], B["box"][1]), max(A["box"][2], B["box"][2]), max(A["box"][3], B["box"][3]))
                    A["n"] += B["n"]; A["parts"] += B["parts"]; groups.pop(j); merged = True; break
            if merged:
                break
    for g in groups:
        if g["n"] < 150 or max(g["box"][2] - g["box"][0], g["box"][3] - g["box"][1]) < 25:
            stats["other"] += 1; continue
        x0, y0, x1, y1 = g["box"]
        X0, Y0, X1, Y1 = max(0, int(x0 * sc) - 6), max(0, int(y0 * sc) - 6), min(a.shape[1], int(x1 * sc) + 6), min(a.shape[0], int(y1 * sc) + 6)
        keep = np.zeros((Y1 - Y0, X1 - X0), bool)       # only this group's own ink (not highlights it overlaps)
        for cp in g["parts"]:
            sl = cp["sl"]; ys, xs = sl[0].start - Y0, sl[1].start - X0
            keep[ys:ys + cp["m"].shape[0], xs:xs + cp["m"].shape[1]] |= cp["m"]
        keep = ndimage.binary_dilation(keep, iterations=2)
        img = Image.fromarray(np.dstack([rgb[Y0:Y1, X0:X1], np.where(keep, a[Y0:Y1, X0:X1], 0).astype(np.uint8)]), "RGBA")
        if max(img.size) > 900:
            img.thumbnail((900, 900))
        buf = io.BytesIO(); img.save(buf, "WEBP", quality=80)
        # The verse beside it: the last verse starting at or above the picture's middle.
        midy = (y0 + y1) / 2
        line = min(words, key=lambda w: abs((w["box"][1] + w["box"][3]) / 2 - midy))
        above = [w for w in words if w["box"][1] <= midy]
        vw = above[-1] if above else words[0]
        first = next(w for w in words if (w["c"], w["v"]) == (vw["c"], vw["v"]))
        pics.append({"b": book, "c": vw["c"], "v": vw["v"], "dy": round((y0 - first["box"][1]) * 2), "w": round((x1 - x0) * 2), "h": round((y1 - y0) * 2),
                     "data": "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()})
        stats["pics"] += 1
    if preview:
        im = page.get_pixmap(dpi=72).pil_image().convert("RGB"); dr = ImageDraw.Draw(im)
        for kind, col, r in marks:
            for w in r:
                dr.rectangle(w["box"], outline={"hl": "orange", "ul": "red", "ring": "purple"}[kind], width=1)
        for g in groups:
            dr.rectangle(g["box"], outline="blue", width=2)
        im.save(Path(preview) / f"p{page.number + 1:04d}.png")
    return items, pics


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pdf"); ap.add_argument("--pages", help="e.g. 40-90 (1-based)"); ap.add_argument("--preview")
    ap.add_argument("--out")
    args = ap.parse_args()
    pdf = Path(args.pdf); doc = pymupdf.open(pdf); bsb = load_bsb()
    lo, hi = (map(int, args.pages.split("-")) if args.pages else (1, doc.page_count))
    if args.preview:
        Path(args.preview).mkdir(parents=True, exist_ok=True)
    stats = {"ok": 0, "approx": 0, "pics": 0, "other": 0, "nobsb": [], "pages": 0}
    items, pics = [], []
    for n in range(lo - 1, min(hi, doc.page_count)):
        it, pc = page_marks(doc, doc[n], bsb, stats, args.preview)
        if it or pc:
            stats["pages"] += 1
        items += it; pics += pc
        if n % 200 == 0:
            print(f"  page {n + 1} of {doc.page_count}…", file=sys.stderr)
    out = Path(args.out) if args.out else pdf.with_name(pdf.stem + " - Scribble marks.json")
    out.write_text(json.dumps({"app": "Scribble marks", "source": pdf.name, "items": items, "pics": pics}), encoding="utf-8")
    print(f"{len(items)} marks ({stats['ok']} matched word for word, {stats['approx']} placed by position), "
          f"{len(pics)} margin pictures, from {stats['pages']} pages. Not placed: {stats['other']} small pen marks"
          + (f"; no BSB verse for {', '.join(stats['nobsb'][:10])}" if stats["nobsb"] else "") + f".\nWrote {out}")


if __name__ == "__main__":
    main()
