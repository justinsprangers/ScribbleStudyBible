"""Download public-domain commentaries for the Study panel's Commentary tab.

Source: the Free Use Bible API (https://bible.helloao.org), which serves CrossWire/SWORD and other
public-domain commentaries as JSON. Tyndale Open Study Notes are CC BY-SA 4.0 (credit kept in the app).
Writes texts/comm/<id>/<BOOK>.json: one entry per chapter, {"i": introduction, "v": {"16": "text", ...}}
(null for a chapter with no notes). Books already written are skipped, so you can stop and re-run.
Run:  python build_commentary.py            (all; takes a while: ~20,000 small requests)
      python build_commentary.py matthew-henry jamieson-fausset-brown   (just these)
"""
import json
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


if __name__ == "__main__":
    main(sys.argv[1:] or IDS)
