"""Build the Study panel's Words data from the Berean interlinear tables (public domain).

Reads ../GospelParallels/data/bsb_tables.xlsx (if missing: python ../GospelParallels/fetch_data.py).
Writes:
  texts/words/<BOOK>.json   per chapter: {verse: [[english, order, original, translit, parsing, strongs], ...]}
                            rows in BSB English order; `order` = position in the Hebrew/Greek verse
  texts/words/parsing.json  {short parsing code: full description}
  texts/strongs/<H|G><n // 100>.json
                            {"G26": {"f": most common form, "t": its translit, "e": [english renderings],
                                     "r": [[b, c, v, rendering index], ...]}}
Run:  python build_words.py   (takes a few minutes; the spreadsheet is large)
"""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import openpyxl

HERE = Path(__file__).parent
SRC = HERE.parent / "GospelParallels" / "data" / "bsb_tables.xlsx"
OUT = HERE / "texts"
CODES = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG "
         "ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT "
         "ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV").split()


def book_names():
    src = (HERE / "bible.js").read_text(encoding="utf-8")
    names = {n: i for i, n in enumerate(re.findall(r'"name":"([^"]+)"', src))}
    names.setdefault("Psalm", names.get("Psalms"))
    names.setdefault("Psalms", names.get("Psalm"))
    names.setdefault("Song of Solomon", names.get("Song of Songs"))
    names.setdefault("Song of Songs", names.get("Song of Solomon"))
    return names


def clean(s):
    return re.sub(r"\s+", " ", str(s) if s is not None else "").strip()


def main():
    if not SRC.exists():
        sys.exit(f"Missing {SRC}. Run: python ../GospelParallels/fetch_data.py")
    names = book_names()
    wb = openpyxl.load_workbook(SRC, read_only=True)
    ws = wb["biblosinterlinear96"]
    books = [defaultdict(lambda: defaultdict(list)) for _ in CODES]
    parsing = {}
    study = defaultdict(lambda: {"forms": Counter(), "eng": [], "engi": {}, "refs": []})
    b = c = v = None
    n = 0
    for i, row in enumerate(ws.iter_rows(min_row=2, values_only=True)):
        heb_sort, grk_sort, _, _, lang, orig, _, translit, pshort, plong, sh, sg, ref = row[:13]
        eng = row[18]
        if ref:
            m = re.match(r"(.+) (\d+):(\d+)$", str(ref).strip())
            if not m or m.group(1) not in names:
                sys.exit(f"Unknown reference {ref!r} (row {i + 2})")
            b, c, v = names[m.group(1)], int(m.group(2)), int(m.group(3))
        if not orig or b is None:
            continue
        heb = lang != "Greek"                           # Hebrew, or the Aramaic of Daniel, Ezra and Jeremiah 10:11
        strongs = (("H" if heb else "G") + str(sh if heb else sg)) if (sh if heb else sg) else ""
        e = clean(eng)
        e = "" if e in ("-", "vvv") else e
        order = int((heb_sort if heb else grk_sort) or 0)
        orig, translit, pshort = clean(orig), clean(translit), clean(pshort)
        if pshort and plong:
            parsing[pshort] = clean(plong)
        books[b][c][v].append([e, order, orig, translit, pshort, strongs])
        if strongs:
            s = study[strongs]
            s["forms"][(orig, translit)] += 1
            key = e.lower().strip(" ,.;:") or "–"
            if key not in s["engi"]:
                s["engi"][key] = len(s["eng"]); s["eng"].append(key)
            s["refs"].append([b, c, v, s["engi"][key]])
        n += 1
        if n % 50000 == 0:
            print(f"  {n} words…", flush=True)
    print(f"{n} words")

    d = OUT / "words"
    d.mkdir(parents=True, exist_ok=True)
    for bi, chs in enumerate(books):
        last = max(chs) if chs else 0
        arr = []
        for ci in range(1, last + 1):
            verses = {}
            for vi, words in sorted(chs.get(ci, {}).items()):
                base = min(w[1] for w in words)            # make order start at 0 within the verse
                verses[str(vi)] = [[w[0], w[1] - base] + w[2:] for w in words]
            arr.append(verses)
        (d / f"{CODES[bi]}.json").write_text(json.dumps(arr, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (d / "parsing.json").write_text(json.dumps(parsing, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    sd = OUT / "strongs"
    sd.mkdir(parents=True, exist_ok=True)
    groups = defaultdict(dict)
    for key, s in study.items():
        num = int(re.sub(r"\D", "", key) or 0)
        form, tr = s["forms"].most_common(1)[0][0]
        groups[f"{key[0]}{num // 100}"][key] = {
            "f": form, "t": tr,
            "e": s["eng"], "r": s["refs"]}
    for g, data in groups.items():
        (sd / f"{g}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = sum(p.stat().st_size for p in list(d.glob("*.json")) + list(sd.glob("*.json")))
    print(f"{len(study)} Strong's numbers, {len(groups)} study files; words + strongs: {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
