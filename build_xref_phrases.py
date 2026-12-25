"""Tie each cross-reference to the words it goes with (the lettered markers in Study -> Cross-refs).

Run from this folder, after build_texts.py and build_words.py:   python build_xref_phrases.py
Reads
  data/tsk/                  the Treasury of Scripture Knowledge (public domain), CrossWire's SWORD module TSK.zip,
                             unzipped (https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/TSK.zip)
  ../GospelParallels/data/eng-kjv2006_usfm/   King James with Strong's numbers
  texts/words/, bible.js     the BSB's words with Strong's numbers
  texts/xref/                OpenBible.info's references (which ones, and their order, stay theirs)
Writes
  texts/xrefp/<BOOK>.json    per chapter {verse: [[first word, last word, [indexes into the verse's texts/xref list]], ...]}
                             word = place in the BSB verse, split on spaces and em dashes, from 0

The Treasury lists references under a catch phrase of the King James ("Out. Ex 4:22; Nu 24:8; Ho 11:1"). The phrase is
found in the KJV verse, then its word in the BSB: same words, else the same Greek/Hebrew word (Strong's), else a word
with the same stem. A phrase that can't be placed is left out; its references are listed without a letter.
"""
import html
import json
import re
import struct
import sys
import zlib
from collections import defaultdict
from pathlib import Path

from build_texts import CODES, GP, HERE, OUT

TSK = HERE / "data" / "tsk" / "modules" / "comments" / "zcom" / "tsk"
ABBR = ("Ge Ex Le Nu De Jos Jdj Ru 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Ne Es Job Ps Pr Ec So Isa Jer La Eze Da Ho Joe Am Ob Jon "
        "Mic Na Hab Zep Hag Zec Mal Mt Mr Lu Joh Ac Ro 1Co 2Co Ga Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe "
        "1Jo 2Jo 3Jo Jude Re").split()
BOOK = {a: i for i, a in enumerate(ABBR)}
BOOK.update({"Jud": 6, "Jdg": 6, "Song": 21, "Mk": 40, "Phi": 49, "Jude": 64})
SMALL = set("a an the and but or nor for of to in on at by with from into unto upon as is are was were be been being am "
            "that this these those it its he she they them him her his their my your our me you we us i thy thine thee "
            "thou ye shall will should would may might have has had hath did do doth not no so then there which who "
            "whom whose what when if o also even now let out up down all one".split())
LEAD = set("a an the my your his her its our their of".split())      # taken along in front of the matched word
unknown = defaultdict(int)


def treasury():
    """{(book, chapter, verse): raw text}; the module's index follows the KJV's verses."""
    out = {}
    for t, lo, hi in (("ot", 0, 39), ("nt", 39, 66)):
        s, v, z = ((TSK / f"{t}.{x}").read_bytes() for x in ("bzs", "bzv", "bzz"))
        blocks = [zlib.decompress(z[o:o + c]) for o, c, _ in struct.iter_unpack("<III", s)]
        ent, i = list(struct.iter_unpack("<IIH", v)), 2
        for b in range(lo, hi):
            i += 1
            for c, ch in enumerate(json.loads((OUT / "kjv" / f"{CODES[b]}.json").read_text(encoding="utf-8"))):
                i += 1
                for n in range(1, len(ch) + 1):
                    k, o, size = ent[i]
                    i += 1
                    if size:
                        out[b, c + 1, n] = blocks[k][o:o + size].decode("utf-8", "replace")
        assert i == len(ent), f"{t}: verse numbering doesn't match the module"
    return out


def parse_refs(s, b, c):
    """'19; 1:22; Ac 12:1-4,23' -> [(b, c, v, c2, v2), ...]"""
    out = []
    for part in s.split(";"):
        part = part.strip().rstrip(".")
        m = re.match(r"((?:[123] ?)?[A-Z][A-Za-z]*)\.?\s*", part)
        if m:
            name = m[1].replace(" ", "")
            if name not in BOOK:
                unknown[name] += 1
                continue
            b, part = BOOK[name], part[m.end():]
            c = 1 if name in ("Ob", "Phm", "2Jo", "3Jo", "Jude", "Jud") and ":" not in part and name != "Jud" else c
        m = re.match(r"(\d+):", part)
        if m:
            c, part = int(m[1]), part[m.end():]
        for x in part.split(","):
            m = re.match(r"\s*(\d+)(?:-(?:(\d+):)?(\d+))?", x)
            if m:
                v = int(m[1])
                out.append((b, c, v, int(m[2] or c), int(m[3] or v)))
    return out


def phrases(raw, b, c):
    """[(catch phrase, refs), ...] of one verse."""
    raw = re.sub(r'<scripRef passage="[^"]*">.*?</scripRef>[^<]*(<br />)?', "", raw, flags=re.S)   # chapter outline
    out = []
    for m in re.finditer(r"([^<>]*)((?:\s*(?:<br />)*\s*<scripRef>.*?</scripRef>)+)", raw, flags=re.S):
        head = html.unescape(m[1]).strip()
        refs, last = [], (b, c)
        for r in re.findall(r"<scripRef>(.*?)</scripRef>", m[2], flags=re.S):
            refs += parse_refs(r, *last)
            if refs:
                last = refs[-1][0], refs[-1][3]
        head = re.split(r"\.(?:\s|$)|\s{2,}", head)[0]
        if head and refs:
            out.append((head, refs))
        elif refs and out:
            out[-1][1].extend(refs)
    return out


def norm(w):
    return re.sub(r"[^a-z0-9']", "", w.lower().replace("’", "'")).strip("'")


def stem(w):
    w = norm(w).replace("'s", "")
    for a, z in (("eth", ""), ("est", ""), ("ing", ""), ("ied", "y"), ("ies", "y"), ("ed", ""), ("es", ""), ("s", ""), ("e", "")):
        if w.endswith(a) and len(w) - len(a) >= 3:
            return w[:-len(a)] + z
    return w


def strongs(s):
    m = re.match(r"([GH])0*(\d+)", s or "")
    return m[1] + m[2] if m else ""


def kjv_book(code):
    """{(c, v): [(word, strongs), ...]}"""
    f = sorted((GP / "eng-kjv2006_usfm").glob(f"*-{code}*.usfm"))[0]
    raw = f.read_text(encoding="utf-8-sig")
    raw = re.sub(r"\\([fx]) .*?\\\1\*", " ", raw, flags=re.S)
    out, c = {}, 0
    for piece in re.split(r"(?=\\[cv] \d)", raw):
        m = re.match(r"\\([cv]) (\d+)", piece)
        if not m:
            continue
        if m[1] == "c":
            c = int(m[2])
            continue
        body, words = piece[m.end():], []
        body = re.sub(r"\\(?:s\d?|d|sp|r|ms\d?) [^\n]*", " ", body)
        for x in re.finditer(r"\\\+?w ([^|\\]*)(?:\|([^\\]*))?\\\+?w\*|\\\+?[a-z]+\d?\*?|([^\s\\]+)", body):
            if x[1] is not None:
                g = re.search(r'strong="([^"]*)"', x[2] or "")
                words += [(w, strongs(g[1] if g else "")) for w in x[1].split()]
            elif x[3] and norm(x[3]):
                words += [(w, "") for w in x[3].split() if norm(w)]
        out[c, int(m[2])] = words
    return out


def bsb():
    """[book][(c, v)] = words of the BSB verse, split exactly like the app does."""
    s = (HERE / "bible.js").read_text(encoding="utf-8")
    out = []
    for bk in json.loads(s[s.index("=") + 1:s.rindex(";")])["books"]:
        d = {}
        for c, blocks in enumerate(bk["ch"]):
            cur = None
            for kind, h in blocks:
                if kind == "h":
                    continue
                for part in re.split(r"(?=<sup data-v=)", h):
                    m = re.match(r'<sup data-v="(\d+)">\d+</sup>', part)
                    t = html.unescape(re.sub(r"<[^>]+>", "", part[m.end():] if m else part))
                    if m:
                        cur = c + 1, int(m[1])
                        d[cur] = t
                    elif cur:
                        d[cur] += " " + t
        out.append({k: re.findall(r"[^\s\u2014]+", t) for k, t in d.items()})
    return out


def tag(words, rows):
    """Strong's number of each BSB word, from its row in texts/words."""
    out, i, N = [""] * len(words), 0, [norm(w) for w in words]
    for r in rows:
        for w in re.findall(r"[^\s\u2014]+", re.sub(r"[\[\]{}]", "", r[0])):
            w = norm(w)
            if not w:
                continue
            for j in range(i, min(i + 4, len(N))):
                if N[j] == w:
                    out[j], i = strongs(r[5]), j + 1
                    break
    return out


def find(seq, sub, at=0):
    for i in range(at, len(seq) - len(sub) + 1):
        if seq[i:i + len(sub)] == sub:
            return i
    return -1


def place(head, at, kj, bw, bs):
    """(KJV index, BSB index or None) of a catch phrase."""
    kn, bn = [norm(w) for w, _ in kj], [norm(w) for w in bw]
    ph = [norm(w) for w in head.split() if norm(w)]
    if not ph:
        return at, None
    k = find(kn, ph, at)
    if k < 0:
        k = find(kn, ph)
    if k < 0 and len(ph) > 1:                    # shortened or elided phrase: its first real word
        real = [w for w in ph if w not in SMALL]
        k = find(kn, real[:1], at) if real else -1
    if k < 0:
        return at, None
    where = k / max(1, len(kn))
    near = lambda xs: min(xs, key=lambda j: abs(j / max(1, len(bn)) - where))
    # the same words
    if len(ph) > 1 or ph[0] not in SMALL:
        hits = [j for j in range(len(bn)) if bn[j:j + len(ph)] == ph]
        if hits and any(w not in SMALL for w in ph):
            return k, near(hits)
    # a small word opens the phrase ("Out", "and the"): the same word where the next real word follows too
    span = kj[k:k + max(len(ph), 1) + 4]
    for off, (w, g) in enumerate(span):
        w0 = norm(w)
        if w0 in SMALL:
            continue
        hits = [j for j in range(len(bn)) if g and bs[j] == g and bn[j] not in SMALL]
        hits = hits or [j for j in range(len(bn)) if bn[j] == w0 or (len(w0) > 3 and stem(bn[j]) == stem(w0))]
        if hits:
            j = near(hits)
            if off and abs(j / max(1, len(bn)) - where) > 0.5:
                continue
            for n in range(1, min(off, 3) + 3):         # "Out ... Egypt": start at the BSB's own "Out"
                if j - n >= 0 and off and bn[j - n] == norm(span[0][0]):
                    return k, j - n
            return k, j
    return k, None


def lead(j, bw, taken):
    """Start at the words that belong to it: 'of the Lord', not 'Lord' (not across punctuation)."""
    n = 0
    while j > 0 and n < 2 and norm(bw[j - 1]) in LEAD and re.search(r"[\w’']$", bw[j - 1]) and j - 1 not in taken:
        j, n = j - 1, n + 1
    return j


def main():
    if not TSK.exists():
        sys.exit("Missing data/tsk. Download and unzip TSK.zip (see the top of this file).")
    tsk, books, dest = treasury(), bsb(), OUT / "xrefp"
    dest.mkdir(exist_ok=True)
    total = lettered = top = toplet = heads = placed = 0
    for b, code in enumerate(CODES):
        xref = json.loads((OUT / "xref" / f"{code}.json").read_text(encoding="utf-8"))
        rows = json.loads((OUT / "words" / f"{code}.json").read_text(encoding="utf-8"))
        kjv, res = kjv_book(code), []
        for ci, ch in enumerate(xref):
            c, o = ci + 1, {}
            for vs, lst in ch.items():
                v = int(vs)
                bw, kj = books[b].get((c, v)), kjv.get((c, v))
                total += len(lst)
                top += 1
                if not bw or not kj or (b, c, v) not in tsk:
                    continue
                bs, at, spots = tag(bw, rows[ci].get(vs, [])), 0, {}
                for head, refs in phrases(tsk[b, c, v], b, c):
                    k, j = place(head, at, kj, bw, bs)
                    at, heads = k, heads + 1
                    if j is not None:
                        placed += 1
                        spots.setdefault(lead(j, bw, spots), []).extend(refs)
                groups, used = defaultdict(list), set()
                for i, (t, _) in enumerate(lst):
                    p = [tuple(map(int, x.split("."))) for x in t.split("-")]
                    a, z = p[0], p[-1]
                    best = None
                    for j, refs in spots.items():
                        for rb, rc, rv, rc2, rv2 in refs:
                            # shares a verse with it (closest start wins)
                            if rb == a[0] and rb == z[0] and (rc, rv) <= z[1:] and (rc2, rv2) >= a[1:]:
                                d = abs(rc - a[1]) * 100 + abs(rv - a[2])
                                if best is None or d < best[0]:
                                    best = d, j
                    if best:
                        groups[best[1]].append(i)
                        used.add(i)
                if not groups:
                    continue
                lettered += len(used)
                toplet += 0 in used
                js = sorted(groups)
                out = []
                for n, j in enumerate(js):
                    end = js[n + 1] - 1 if n + 1 < len(js) else len(bw) - 1
                    e = j
                    while e < min(end, j + 7) and not (e > j and re.search(r"[.,;:?!”)]$", bw[e])) and not re.search(r"[.;:?!”)]$", bw[e]):
                        e += 1
                    out.append([j, e, groups[j]])
                o[vs] = out
            res.append(o)
        (dest / f"{code}.json").write_text(json.dumps(res, separators=(",", ":")), encoding="utf-8")
    print(f"catch phrases placed: {placed} of {heads}")
    print(f"references with a letter: {lettered} of {total}; the top one of a verse: {toplet} of {top}")
    print("unknown books:", dict(unknown))


if __name__ == "__main__":
    main()
