"""Build the King James word study: which KJV word stands for which Hebrew/Greek word.

Reads ../GospelParallels/data/eng-kjv2006_usfm/ (public domain KJV with a Strong's number on most words) and
texts/words/ (run build_words.py first), and lines the two up verse by verse. Writes:
  texts/wordsk/<BOOK>.json   per chapter: {verse: [[english, first word, word count, row, lead] or
                             [english, first word, word count, -1, lead, strongs], ...]} in KJV order.
                             first word = place among the verse's words (as wordmatch.js toks splits them);
                             lead = the untagged words just before it ("In the" + "beginning"), counted in both;
                             row = index into the same verse of texts/words; -1 = no matching word there
  texts/strongsk/<H|G><n // 100>.json   {"G26": {"e": [KJV renderings], "r": [[b, c, v, rendering index], ...]}}
A KJV number counts as a match only if the same number is in that verse of texts/words, or its dictionary form is:
the KJV's tags number some forms separately (G2076 "is" for G1510 "to be"); those pairs are worked out in aliases().
Run:  python build_kjv_words.py   (under a minute; --aliases lists the pairs)
"""
import html
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from build_texts import CODES

HERE = Path(__file__).parent
SRC = HERE.parent / "GospelParallels" / "data" / "eng-kjv2006_usfm"
OUT = HERE / "texts"
TOK = re.compile(r"[a-z0-9]+(?:'[a-z]+)?")
GAP = 8          # two KJV words for one original word ("should ... perish") are at most this many words apart
# Little words left out of a rendering when they only lead up to it ("and he went" + "up" counts as "went up")
SMALL = set("""i you he she it we they me him her us them my your his its our their mine yours thee thou ye thy thine
on at in of the a an to and or but for with by from into onto upon unto will shall would should be is are was were been
am that this these those which who whom what so as not no all up out down have hath had hast shalt wilt let may might
mayest did do doth dost didst when there then against even also o every behold if now therefore because thereof any
thus neither nor over like yet among after own art more how than until till himself themselves thyself itself under yea
before none whose toward where wherefore being through between pray both why such concerning other though according
whereof therein wherein thereon could can must lest again very away saying""".split())
COMMON = {"G3588", "G2532", "G1161", "G3739", "H853"}      # in nearly every verse, so sharing one proves nothing

# Pairs aliases() finds that are only chance (checked by hand, 2027-01): different words that share a few verses.
CHANCE = set("G281 G1473 G80 G3568 G1563 G1994 G5315 G1799 G5024 G2348 H6153 H4325 H4941".split())


def toks(s):
    return [(m.start(), m.group()) for m in TOK.finditer(s.lower().replace("\u2019", "'").replace("\u2018", "'"))]


def read_book(code):
    """{(c, v): [[english, first word, word count, strongs, lead], ...]}, {(c, v): [words]}"""
    raw = sorted(SRC.glob(f"*-{code}*.usfm"))[0].read_text(encoding="utf-8-sig")
    raw = re.sub(r"\\([fx]) .*?\\\1\*", "", raw, flags=re.S)
    segs, words, c = {}, {}, 0
    for piece in re.split(r"(?=\\[cv] \d)", raw):
        m = re.match(r"\\([cv]) (\d+)", piece)
        if not m:
            continue
        if m[1] == "c":
            c = int(m[2])
            continue
        body = re.sub(r"\\(?:s\d?|d|sp|r|ms\d?|cl) [^\n]*", " ", piece[m.end():]).replace("\n", " ")
        text, spans = "", []
        for x in re.finditer(r"\\\+?w ([^|\\]*)\|strong=\"([GH])0*(\d+)\"\\\+?w\*|\\\+?[a-z]+\d?(?:\*| |$)|([^\\]+|\\)", body):
            if x[1] is not None:
                spans.append((len(text), len(text) + len(x[1]), x[2] + x[3]))
                text += x[1]
            elif x[4]:
                text += x[4]
        ts, out, end = toks(text), [], 0
        for a, b, sid in spans:
            lead = re.split(r"[.,;:?!()\u2014\u00b6]", text[end:a])[-1]
            end = b
            k = [i for i, (p, _) in enumerate(ts) if a <= p < b]
            if k:
                out.append([re.sub(r"\s+", " ", text[a:b]).strip(" ,.;:\u00b6"), k[0], len(k), sid, re.sub(r"\s+", " ", lead).strip()])
        segs[c, int(m[2])] = out
        words[c, int(m[2])] = [t for _, t in ts]
    return segs, words


def aliases(books):
    """{KJV number: number in texts/words} for forms the KJV's tags number on their own."""
    pair, seen, base, total = defaultdict(Counter), Counter(), Counter(), 0
    for segs, rows in books:
        for (c, v), ss in segs.items():
            rs, ks = {r[5] for r in rows(c, v)} - COMMON - {""}, {s[3] for s in ss}
            total += 1
            base.update(rs)
            for s in ks - rs - COMMON:
                seen[s] += 1
                pair[s].update(rs - ks)
    out = {}
    for s, n in seen.items():
        if s in CHANCE:
            continue
        best = [(k, r) for r, k in pair[s].most_common(3) if r[0] == s[0]]
        if not best:
            continue
        k, r = max(best, key=lambda x: (x[0], -base[x[1]]))
        # seen together at least 3 times, in most of the verses, and far more often than chance
        if k >= 3 and k / n >= 0.6 and k / n > 5 * base[r] / total:
            out[s] = (r, k, n)
    return out


def match(segs, rows, alias):
    """Row index (or -1) for each KJV segment."""
    by, res = defaultdict(list), [-1] * len(segs)
    for i, r in enumerate(rows):
        if r[5]:
            by[r[5]].append(i)
    groups = defaultdict(list)
    for i, s in enumerate(segs):
        sid = s[3] if s[3] in by else alias.get(s[3], ("",))[0]
        if sid in by:
            groups[sid].append(i)
    span = max([r[1] for r in rows] or [0]) + 1
    # the sure ones first (one KJV word, one original word): they say where in the verse the others belong
    sure = sorted((g[0], rows[by[sid][0]][1]) for sid, g in groups.items() if len(g) == 1 and len(by[sid]) == 1)

    def place(i):
        if not sure:
            return i / max(1, len(segs)) * span
        k = min(sure, key=lambda a: abs(a[0] - i))
        return k[1] + (i - k[0])

    for sid, g in groups.items():
        rs = sorted(by[sid], key=lambda i: rows[i][1])
        parts = [[i] for i in g]
        while len(parts) > len(rs):              # more KJV pieces than original words: join the closest neighbors
            gaps = [(segs[b[0]][1] - segs[a[-1]][1] - segs[a[-1]][2], k) for k, (a, b) in enumerate(zip(parts, parts[1:]))]
            d, k = min(gaps)
            if d > GAP:
                break
            parts[k] += parts.pop(k + 1)
        # in order, each part to the word nearest its place; leftovers on either side stay unmatched
        P, R = len(parts), len(rs)
        cost = [[abs(place(p[0]) - rows[r][1]) for r in rs] for p in parts]
        INF = 1e9
        skip = 1000                               # match as many as possible, then as near as possible
        best = [[0] * (R + 1) for _ in range(P + 1)]
        for a in range(1, P + 1):
            best[a][0] = a * skip
        for a in range(1, P + 1):
            for b in range(1, R + 1):
                best[a][b] = min(best[a][b - 1], best[a - 1][b] + skip, best[a - 1][b - 1] + cost[a - 1][b - 1])
        a, b = P, R
        while a and b:
            if best[a][b] == best[a][b - 1]:
                b -= 1
            elif best[a][b] == best[a - 1][b] + skip:
                a -= 1
            else:
                for i in parts[a - 1]:
                    res[i] = rs[b - 1]
                a, b = a - 1, b - 1
    return res


def join(pieces):
    """English of the KJV pieces standing for one word: neighbors run on, others get an ellipsis."""
    s = ""
    for i, p in enumerate(pieces):
        lead = p[4].split()
        while lead and re.sub(r"\W", "", lead[0]).lower() in SMALL:
            lead.pop(0)
        near = i and p[1] - len(toks(p[4])) <= pieces[i - 1][1] + pieces[i - 1][2]
        s += (" " if near else " \u2026 " if i else "") + " ".join(lead + [p[0]])
    return s


def main():
    books = []
    for code in CODES:
        w = json.loads((OUT / "words" / f"{code}.json").read_text(encoding="utf-8"))
        segs, words = read_book(code)
        text = json.loads((OUT / "kjv" / f"{code}.json").read_text(encoding="utf-8"))
        bad = 0
        for (c, v), t in words.items():
            page = html.unescape(re.sub(r"<[^>]+>", "", (text[c - 1][v - 1] if v <= len(text[c - 1]) else "") or ""))
            bad += [x for _, x in toks(page)] != t
        if bad:
            print(f"{code}: {bad} verses read differently from texts/kjv")
        books.append((segs, lambda c, v, w=w: w[c - 1].get(str(v), []) if c <= len(w) else []))
    alias = aliases(books)
    if "--aliases" in sys.argv:
        for s, (r, k, n) in sorted(alias.items(), key=lambda x: -x[1][2]):
            print(s, r, f"{k}/{n}")
        return
    ours = {r[5] for (segs, rows) in books for cv in segs for r in rows(*cv)}
    study, n, hit = defaultdict(lambda: {"e": [], "i": {}, "r": []}), 0, 0
    (OUT / "wordsk").mkdir(exist_ok=True)
    (OUT / "strongsk").mkdir(exist_ok=True)
    for b, (segs, rows) in enumerate(books):
        out = [{} for _ in range(max(c for c, _ in segs))]
        for (c, v), ss in segs.items():
            rs = rows(c, v)
            res, line, done = match(ss, rs, alias), [], set()
            for i, (s, r) in enumerate(zip(ss, res)):
                n, hit = n + 1, hit + (r >= 0)
                sid = rs[r][5] if r >= 0 else s[3] if s[3] in ours else alias.get(s[3], (s[3],))[0]
                k = len(toks(s[4]))
                line.append([s[0], s[1] - k, s[2] + k, r, s[4]] + ([] if r >= 0 else [sid]))
                if r >= 0 and r in done:
                    continue                      # counted with its first piece
                done.add(r)
                e = join([x for x, y in zip(ss, res) if y == r] if r >= 0 else [s]).lower()
                st = study[sid]
                if e not in st["i"]:
                    st["i"][e] = len(st["e"])
                    st["e"].append(e)
                st["r"].append([b, c, v, st["i"][e]])
            if line:
                out[c - 1][str(v)] = line
        (OUT / "wordsk" / f"{CODES[b]}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    groups = defaultdict(dict)
    for k, s in study.items():
        groups[f"{k[0]}{int(k[1:]) // 100}"][k] = {"e": s["e"], "r": s["r"]}
    for g, d in groups.items():
        (OUT / "strongsk" / f"{g}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = sum(p.stat().st_size for k in ("wordsk", "strongsk") for p in (OUT / k).glob("*.json"))
    print(f"{n} tagged KJV pieces, {hit} matched ({hit / n:.1%}); {len(alias)} form numbers mapped; "
          f"{len(study)} Strong's numbers; {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
