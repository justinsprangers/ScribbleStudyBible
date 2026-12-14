"""Build the Study panel's data: parallel translations and cross-references.

Writes, one file per book (loaded only when you open that book):
  texts/<tr>/<BOOK>.json   [[verse html, ...] per chapter]   (index = verse - 1; "" if missing)
  texts/xref/<BOOK>.json   [{verse: [[target, votes], ...]} per chapter], most votes first
                           target = "b.c.v" or "b.c.v-b.c.v" (b = book index in bible.js order)

NET (copyrighted, free non-commercial use; see USFM_DIRS for where to put its USFM): texts/net/.
Sources (already downloaded for the other projects; nothing is fetched here):
  ../GospelParallels/data/  blb.txt, eng-kjv2006_usfm/, eng-web_usfm/, engylt_usfm/
                            (if missing: python ../GospelParallels/fetch_data.py)
  ../BiblePDF/data/cross_references.txt   (OpenBible.info, CC BY)

BLB, KJV, WEB and YLT are public domain; the NET is used under its non-commercial terms. Run:  python build_texts.py
"""
import html
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent
GP = HERE.parent / "GospelParallels" / "data"
XREF = HERE.parent / "BiblePDF" / "data" / "cross_references.txt"
OUT = HERE / "texts"

CODES = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG "
         "ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT "
         "ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV").split()
OSIS = ("Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov "
        "Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt "
        "Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas "
        "1Pet 2Pet 1John 2John 3John Jude Rev").split()
USFM_DIRS = {"kjv": "eng-kjv2006_usfm", "web": "eng-web_usfm", "ylt": "engylt_usfm",
             # NET Bible: Scripture text only (parse_usfm drops the few translators' notes, which are \f footnotes).
             # Free non-commercial use is allowed with the (NET) notice (netbible.com/copyright). Download:
             # https://ebible.org/Scriptures/engnet_usfm.zip, unzipped into data/net/usfm/ (gitignored).
             "net": HERE / "data" / "net" / "usfm"}


def chapter_counts():
    """Chapters per book from bible.js, so every translation has the same shape."""
    src = (HERE / "bible.js").read_text(encoding="utf-8")
    data = json.loads(src[src.index("{"):].rstrip().rstrip(";"))
    return [len(b["ch"]) for b in data["books"]]


def parse_usfm(path):
    """{(c, v): html} for one book; words of Jesus in <span class="wj">."""
    raw = path.read_text(encoding="utf-8-sig")
    raw = re.sub(r"\\f .*?\\f\*", "", raw, flags=re.S)                   # footnotes
    raw = re.sub(r"\\x .*?\\x\*", "", raw, flags=re.S)                   # cross-refs
    raw = re.sub(r"\\\+?w ([^|\\]*)\|[^\\]*\\\+?w\*", r"\1", raw)         # \w word|strong\w*
    raw = re.sub(r"\\\+?(add|nd|tl|bk|it|em|qs|sc|pn|qt|bd|bdit|sls|ord) ", "", raw)
    raw = re.sub(r"\\\+?(add|nd|tl|bk|it|em|qs|sc|pn|qt|bd|bdit|sls|ord)\*", "", raw)
    raw = raw.replace("\\+wj", "\\wj")
    skip = {"id", "ide", "usfm", "h", "toc1", "toc2", "toc3", "mt", "mt1", "mt2", "mt3", "s", "s1", "s2",
            "s3", "ms", "ms1", "mr", "sp", "rem", "cl", "sr", "r", "d"}
    segs, c, v, wj = {}, 0, 0, False
    for line in raw.splitlines():
        line = line.strip()
        m = re.match(r"\\(\w+\*?)\s?(.*)", line)
        if m:
            tag, rest = m.group(1), m.group(2)
            if tag in skip:
                continue
            if tag == "c":
                c, v = int(rest.split()[0]), 0
                continue
            body = rest if not tag.startswith("v") else line
        else:
            body = line
        body = " " + body                 # a new line (e.g. poetry) is a word break
        for tok in re.split(r"(\\v \d+[a-z]?(?: |$)|\\wj\*|\\wj |\\[a-z]+\d?\*? ?)", body):
            if not tok:
                continue
            if re.match(r"\\v \d", tok):
                v = int(re.match(r"\d+", tok[3:]).group())
                segs.setdefault((c, v), [])
                continue
            if tok == "\\wj ":
                wj = True
                continue
            if tok == "\\wj*":
                wj = False
                continue
            if tok.startswith("\\") or not v:
                continue
            segs[(c, v)].append((tok, wj))
    out = {}
    for key, parts in segs.items():
        s = "".join('<span class="wj">' + html.escape(t, quote=False) + "</span>" if w else html.escape(t, quote=False)
                    for t, w in parts)
        s = re.sub(r"\s+", " ", s).replace("\u00b6", "").strip()
        s = re.sub(r"([\u201c\u2018]) ", r"\1", s)     # no space after an opening quote (left by removed markers)
        s = s.replace('</span><span class="wj">', "").replace('</span> <span class="wj">', " ")
        out[key] = s.replace('<span class="wj"> ', '<span class="wj">')
    return out


def parse_blb(path):
    names = {}
    src = (HERE / "bible.js").read_text(encoding="utf-8")
    for i, n in enumerate(re.findall(r'"name":"([^"]+)"', src)):
        names[n] = i
    names["Psalm"] = names["Psalms"] if "Psalms" in names else names.get("Psalm")
    names["Song of Solomon"] = names.get("Song of Songs", names.get("Song of Solomon"))
    books = defaultdict(dict)
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        m = re.match(r"(.+?) (\d+):(\d+)\t(.*)", line)
        if not m:
            continue
        b = names.get(m.group(1))
        if b is None:
            sys.exit(f"BLB: unknown book name {m.group(1)!r}")
        books[b][(int(m.group(2)), int(m.group(3)))] = html.escape(m.group(4).strip(), quote=False)
    return books


def write_book(tr, b, verses, nch):
    chs = [[] for _ in range(nch)]
    for (c, v), s in verses.items():
        if 1 <= c <= nch:
            ch = chs[c - 1]
            while len(ch) < v:
                ch.append("")
            ch[v - 1] = s
    d = OUT / tr
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{CODES[b]}.json").write_text(json.dumps(chs, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return sum(1 for ch in chs for s in ch if s)


def build_xrefs(counts):
    idx = {o: i for i, o in enumerate(OSIS)}

    def ref(r):
        bk, c, v = r.split(".")
        return f"{idx[bk]}.{c}.{v}"

    per = [defaultdict(lambda: defaultdict(list)) for _ in CODES]
    n = 0
    with open(XREF, encoding="utf-8") as f:
        next(f)
        for line in f:
            frm, to, votes = line.rstrip("\n").split("\t")
            votes = int(votes)
            if votes < 1:                    # negative/zero votes: users judged these unhelpful
                continue
            bk, c, v = frm.split(".")
            tgt = "-".join(ref(p) for p in to.split("-"))
            per[idx[bk]][int(c)][int(v)].append([tgt, votes])
            n += 1
    d = OUT / "xref"
    d.mkdir(parents=True, exist_ok=True)
    for b, chs in enumerate(per):
        arr = []
        for c in range(1, counts[b] + 1):
            arr.append({str(v): sorted(lst, key=lambda x: -x[1]) for v, lst in sorted(chs.get(c, {}).items())})
        (d / f"{CODES[b]}.json").write_text(json.dumps(arr, separators=(",", ":")), encoding="utf-8")
    return n


def main():
    counts = chapter_counts()
    for tr, folder in USFM_DIRS.items():
        src = folder if isinstance(folder, Path) else GP / folder
        if not src.exists():
            sys.exit(f"Missing {src}. " + ("Download and unzip it (see USFM_DIRS)." if isinstance(folder, Path) else "Run: python ../GospelParallels/fetch_data.py"))
        total = 0
        for b, code in enumerate(CODES):
            hits = sorted(src.glob(f"*-{code}*.usfm"))
            if not hits:
                print(f"  {tr}: no file for {code}")
                continue
            total += write_book(tr, b, parse_usfm(hits[0]), counts[b])
        print(f"{tr}: {total} verses")
    blb = parse_blb(GP / "blb.txt")
    print(f"blb: {sum(write_book('blb', b, blb.get(b, {}), counts[b]) for b in range(len(CODES)))} verses")
    print(f"xref: {build_xrefs(counts)} cross-references")
    size = sum(p.stat().st_size for p in OUT.rglob("*.json"))
    print(f"texts/: {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
