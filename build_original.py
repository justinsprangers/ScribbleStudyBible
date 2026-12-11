"""Build the original-language texts (Hebrew OT, Septuagint Greek OT, Greek NT) in BSB versification.

  texts/heb/<BOOK>.json    Hebrew OT (Westminster Leningrad Codex, public domain), taken from the Berean
                           interlinear tables already in texts/words (run build_words.py first): each verse's
                           words in Hebrew order, so it lines up verse for verse with the BSB.
  texts/lxx/<BOOK>.json    Septuagint Greek OT (Brenton's edition, public domain), downloaded from the Free Use
                           Bible API (bible.helloao.org, eBible.org's grcbrent) and moved from Septuagint to
                           English numbering where they differ (Psalms, Joel, Malachi, Jeremiah's order, Ezra-
                           Nehemiah, Daniel 3, psalm titles folded into verse 1). Additions (Greek Esther, Prayer of Azariah, Psalm 151) are left out.
  texts/grknt/<BOOK>.json  Greek NT: Statistical Restoration (Center for New Testament Restoration, CC BY 4.0).
Same format as build_texts.py: per book, per chapter, a list of verse strings (index = verse - 1).
Run:  python build_original.py      (downloads ~1,200 chapter files once; cached in data/original/)
"""
import json
import re
import time
import urllib.error
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).parent
TEXTS = HERE / "texts"
CACHE = HERE / "data" / "original"
API = "https://bible.helloao.org/api"
OT = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM "
      "EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL").split()
NT = "MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split()


def get(url):
    f = CACHE / (re.sub(r"[^A-Za-z0-9]+", "_", url.split("/api/")[1]))
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    for k in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "InkBible-build/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                d = json.load(r)
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if k == 3:
                raise
            time.sleep(2 * (k + 1))
        except Exception:
            if k == 3:
                raise
            time.sleep(2 * (k + 1))
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    return d


def verses_of(tr, book, ch):
    """{verse: text} for one chapter of an API translation."""
    d = get(f"{API}/{tr}/{book}/{ch}.json")
    if not d:
        return {}
    out = {}
    for x in d["chapter"]["content"]:
        if x.get("type") != "verse":
            continue
        t = " ".join(p if isinstance(p, str) else p.get("text", "") for p in x.get("content", []))
        t = re.sub(r"\s+([,.;:·])", r"\1", t)
        t = re.sub(r"\s+", " ", t.replace("˚", "")).strip()
        if t:
            out[x["number"]] = t
    return out


def bsb_counts():
    """Verses per chapter in BSB versification, from texts/words (same versification as bible.js)."""
    counts = {}
    for code in OT + NT:
        w = json.loads((TEXTS / "words" / f"{code}.json").read_text(encoding="utf-8"))
        counts[code] = [max(map(int, ch)) if ch else 0 for ch in w]
    return counts


def write(folder, code, verses, counts):
    """verses: {(c, v): text} -> list per chapter of verse strings."""
    arr = [[""] * n for n in counts[code]]
    extra = 0
    for (c, v), t in verses.items():
        if 1 <= c <= len(arr) and 1 <= v <= len(arr[c - 1]):
            arr[c - 1][v - 1] = t
        else:
            extra += 1
    (TEXTS / folder).mkdir(parents=True, exist_ok=True)
    (TEXTS / folder / f"{code}.json").write_text(json.dumps(arr, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    missing = sum(1 for ch in arr for t in ch if not t)
    return missing, extra


# ---------------------------------------------------------------- Hebrew (from the Berean tables)
def build_hebrew(counts):
    report = []
    for code in OT:
        w = json.loads((TEXTS / "words" / f"{code}.json").read_text(encoding="utf-8"))
        verses = {}
        for ci, ch in enumerate(w, 1):
            for v, rows in ch.items():
                words = [r[2] for r in sorted(rows, key=lambda r: r[1])]
                text = ""
                for x in words:
                    text += x if (not text or text.endswith("־")) else " " + x
                verses[(ci, int(v))] = text
        report.append((code, *write("heb", code, verses, counts)))
    return report


# ---------------------------------------------------------------- Septuagint -> English numbering
def psalm_map(c, v):
    """LXX psalm (c, v) -> English (c, v), or None (Psalm 151)."""
    if c <= 8 or 148 <= c <= 150:
        return c, v
    if c == 9:
        return (9, v) if v <= 21 else (10, v - 21)
    if 10 <= c <= 112:
        return c + 1, v
    if c == 113:
        return (114, v) if v <= 8 else (115, v - 8)
    if c == 114:
        return 116, v
    if c == 115:
        return 116, v + 9
    if 116 <= c <= 145:
        return c + 1, v
    if c == 146:
        return 147, v
    if c == 147:
        return 147, v + 11
    return None


# LXX Jeremiah chapter (and verse range) -> Hebrew/English chapter and verse offset
JER = [  # (lxx_ch, v_from, v_to, eng_ch, add)
    (25, 14, 20, 49, 20), (26, 1, 99, 46, 0), (27, 1, 99, 50, 0), (28, 1, 99, 51, 0),
    (29, 1, 7, 47, 0), (29, 8, 23, 49, -1), (30, 1, 5, 49, 0), (30, 6, 11, 49, 22), (30, 12, 16, 49, 11),
    (31, 1, 99, 48, 0), (32, 1, 99, 25, 14), (51, 31, 35, 45, -30),
]


def jer_map(c, v):
    for lc, a, b, ec, add in JER:
        if c == lc and a <= v <= b:
            return ec, v + add
    if 33 <= c <= 51:
        return c - 7, v
    return c, v


def lxx_map(code, c, v):
    """API book code, LXX (c, v) -> (BSB code, c, v) or None."""
    if code == "PSA":
        r = psalm_map(c, v)
        return ("PSA", *r) if r else None
    if code == "JOL":
        if c == 3:
            return "JOL", 2, v + 27
        if c == 4:
            return "JOL", 3, v
    if code == "MAL" and c == 3 and v >= 19:
        return "MAL", 4, v - 18
    if code == "JER":
        return ("JER", *jer_map(c, v))
    if code == "EZR":            # 2 Esdras = Ezra 1-10 + Nehemiah 1-13
        return ("EZR", c, v) if c <= 10 else ("NEH", c - 10, v)
    if code == "ESG":            # Greek Esther: keep the Hebrew chapters only
        return ("EST", c, v) if c <= 10 else None
    if code == "DAG":            # Greek Daniel: drop the Prayer of Azariah / Song of the Three (3:24-90)
        if c == 3 and 24 <= v <= 90:
            return None
        if c == 3 and v > 90:
            return "DAN", 3, v - 67
        return ("DAN", c, v) if c <= 12 else None
    return code, c, v


def build_lxx(counts):
    books = {b["id"]: b["numberOfChapters"] for b in get(f"{API}/grc_bre/books.json")["books"]}
    wanted = [b for b in books if b in OT or b in ("ESG", "DAG")]
    out = defaultdict(dict)
    jobs = [(b, c) for b in wanted for c in range(1, books[b] + 1)]
    with ThreadPoolExecutor(6) as pool:
        for (b, c), vs in zip(jobs, pool.map(lambda j: verses_of("grc_bre", *j), jobs)):
            for v, t in vs.items():
                m = lxx_map(b, c, v)
                if m:
                    code, ec, ev = m
                    key = (ec, ev)
                    out[code][key] = (out[code][key] + " " + t) if key in out[code] else t
    # Brenton numbers psalm titles as verses (Hebrew style); English Bibles fold the title into verse 1.
    ps, fixed = out.get("PSA", {}), {}
    for c in range(1, 151):
        vs = {v: t for (cc, v), t in ps.items() if cc == c}
        shift = max(vs, default=0) - counts["PSA"][c - 1]
        for v, t in vs.items():
            nv = max(1, v - shift) if shift > 0 else v
            fixed[(c, nv)] = (fixed[(c, nv)] + " " + t) if (c, nv) in fixed else t
    out["PSA"] = fixed
    return [(code, *write("lxx", code, out.get(code, {}), counts)) for code in OT]


# ---------------------------------------------------------------- Greek NT
def build_nt(counts):
    books = {b["id"]: b["numberOfChapters"] for b in get(f"{API}/grc_sr/books.json")["books"]}
    report = []
    for code in NT:
        jobs = list(range(1, books.get(code, 0) + 1))
        with ThreadPoolExecutor(6) as pool:
            chs = list(pool.map(lambda c: verses_of("grc_sr", code, c), jobs))
        verses = {(c, v): t for c, vs in zip(jobs, chs) for v, t in vs.items()}
        report.append((code, *write("grknt", code, verses, counts)))
    return report


def show(name, report):
    total = sum(r[1] for r in report)
    print(f"\n{name}: {total} BSB verses with no text" + "".join(f"\n  {c}: {m} missing, {x} beyond BSB verses" for c, m, x in report if m or x))


if __name__ == "__main__":
    counts = bsb_counts()
    show("Hebrew", build_hebrew(counts))
    show("Greek NT", build_nt(counts))
    show("Septuagint", build_lxx(counts))
