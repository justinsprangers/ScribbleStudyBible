"""Download public-domain commentaries for the Study panel's Commentary tab.

Source: the Free Use Bible API (https://bible.helloao.org), which serves CrossWire/SWORD and other
public-domain commentaries as JSON. Tyndale Open Study Notes are CC BY-SA 4.0 (credit kept in the app).
Writes texts/comm/<id>/<BOOK>.json: one entry per chapter, {"i": introduction, "v": {"16": "text", ...}}
(null for a chapter with no notes). Books already written are skipped, so you can stop and re-run.
Run:  python build_commentary.py            (all; takes a while: ~20,000 small requests)
      python build_commentary.py matthew-henry jamieson-fausset-brown   (just these)
      python build_commentary.py --index    (only rebuild texts/commx from the files in texts/comm; also done after a download)
texts/commx (in the repo) says who comments on what: <BOOK>.json = per chapter {id: [verse, words, verse, words, ...]},
summary.json = {id: [% of chapters with notes in Law, History, Poetry, Prophets, Gospels, Acts, Letters, Revelation]}.
"""
import json
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

API = "https://bible.helloao.org/api/c"
OUT = Path(__file__).parent / "texts" / "comm"
# English commentaries (same ids as the API; backgrounds for each live in js/commentary.js)
IDS = ["matthew-henry", "jamieson-fausset-brown", "adam-clarke", "john-gill", "barnes", "john-calvin",
       "keil-delitzsch", "tyndale", "pnt", "family", "burkitt", "abbott", "geneva", "scofield", "dtn",
       "tfg", "catena", "lightfoot", "luther"]


def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Scribble-build/1.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None                     # the API lists a few chapters it doesn't have
            if k == tries - 1:
                raise RuntimeError(f"{url}: {e}")
            time.sleep(2 * (k + 1))
        except Exception as e:
            if k == tries - 1:
                raise RuntimeError(f"{url}: {e}")
            time.sleep(2 * (k + 1))


def clean(parts):
    text = "".join(p if isinstance(p, str) else p.get("text", "") for p in parts or [])
    return text.replace("\r", "").strip()


def chapter(cid, book, n):
    r = get(f"{API}/{cid}/{book}/{n}.json")
    if not r:
        return None
    d = r["chapter"]
    verses = {str(x["number"]): clean(x.get("content")) for x in d.get("content", []) if x.get("type") == "verse"}
    verses = {k: v for k, v in verses.items() if v}
    intro = (d.get("introduction") or "").strip()
    if not verses and not intro:
        return None
    out = {"v": verses}
    if intro:
        out["i"] = intro
    return out


def main(ids):
    for cid in ids:
        books = get(f"{API}/{cid}/books.json")["books"]
        d = OUT / cid
        d.mkdir(parents=True, exist_ok=True)
        done = 0
        for bk in books:
            f = d / f"{bk['id']}.json"
            if f.exists():
                continue
            n = bk.get("numberOfChapters") or 0
            with ThreadPoolExecutor(6) as pool:
                chs = list(pool.map(lambda c: chapter(cid, bk["id"], c), range(1, n + 1)))
            while chs and chs[-1] is None:
                chs.pop()
            f.write_text(json.dumps(chs, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            done += 1
        size = sum(p.stat().st_size for p in d.glob("*.json"))
        print(f"{cid}: {len(books)} books ({done} new), {size / 1e6:.1f} MB", flush=True)


def build_index():
    src = (Path(__file__).parent / "bible.js").read_text(encoding="utf-8")
    codes = re.findall(r'"code":"([1-3A-Z]{3})"', src)
    out = OUT.parent / "commx"
    out.mkdir(exist_ok=True)
    ends, sums, chapters = [4, 16, 21, 38, 42, 43, 64, 65], {i: [0] * 8 for i in IDS}, [0] * 8
    for b, code in enumerate(codes):
        sec = next(k for k, z in enumerate(ends) if b <= z)
        book = {}
        for i in IDS:
            f = OUT / i / f"{code}.json"
            for c, ch in enumerate(json.loads(f.read_text(encoding="utf-8")) if f.exists() else []):
                if ch and (ch.get("v") or ch.get("i")):      # only a chapter introduction = verse 0
                    vs = sorted((int(v), len(t.split())) for v, t in (ch.get("v") or {0: ch["i"]}).items())
                    book.setdefault(c, {})[i] = [x for p in vs for x in p]
                    sums[i][sec] += 1
        n = max(book) + 1 if book else 0
        chapters[sec] += n
        (out / f"{code}.json").write_text(json.dumps([book.get(c) for c in range(n)], separators=(",", ":")), encoding="utf-8")
    (out / "summary.json").write_text(json.dumps({i: [round(100 * x / chapters[k]) for k, x in enumerate(s)] for i, s in sums.items()}, separators=(",", ":")), encoding="utf-8")
    print("texts/commx written")


if __name__ == "__main__":
    if sys.argv[1:] != ["--index"]:
        main(sys.argv[1:] or IDS)
    build_index()
