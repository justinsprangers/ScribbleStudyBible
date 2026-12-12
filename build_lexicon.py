"""Build texts/lex/<G|H><n/100>.json (word definitions for the Study panel's Words tab).

Source: STEPBible's Translators Brief lexicons (CC BY 4.0, www.STEPBible.org, Tyndale House Cambridge):
  TBESG (Greek, based on Abbott-Smith) and TBESH (Hebrew, based on BDB), downloaded from
  github.com/STEPBible/STEPBible-Data/tree/master/Lexicons into data/lex/TBESG.txt and data/lex/TBESH.txt
  (data/ is gitignored; the built texts/lex/ files are committed).

Output per Strong's number (same ids as texts/strongs, e.g. "G26", "H430"):
  [gloss, definition HTML]. Hebrew numbers split into several meanings (H0157G "to love", H0157H "friend")
  are combined into one entry with a heading per meaning. The HTML keeps only <b>, <i>, <br> and verse
  references, turned into <a class="lref" data-r="book.chapter.verse"> (book = 0-65, chapter from 1).

Run: python build_lexicon.py
"""
import json, os, re, html
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'data', 'lex')
OUT = os.path.join(HERE, 'texts', 'lex')

BOOKS = ('Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam '
         'Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php '
         'Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev').split()
BOOK = {b.lower(): i for i, b in enumerate(BOOKS)}
BOOK.update({'eze': 26, 'joe': 28, 'nah': 33, 'mar': 40, 'joh': 42, 'phi': 49, 'jam': 58, 'jude': 64, 'sol': 21})

REF = re.compile(r"""<ref=['"]([^'"]*)['"]>(.*?)</ref>""", re.S)
LOOSE_REF = re.compile(r'<ref[^>]*>|</ref>')


def ref_link(m):
    target, text = m.group(1), m.group(2)
    r = re.match(r'\s*([1-3]?[A-Za-z]+)\.(\d+)(?:\.(\d+))?', target)
    if r and r.group(1).lower() in BOOK:
        b, c, v = BOOK[r.group(1).lower()], int(r.group(2)), int(r.group(3) or 0)
        return f'<a class="lref" data-r="{b}.{c}.{v}">{text}</a>'
    return text


def clean(h):
    h = REF.sub(ref_link, h)
    h = LOOSE_REF.sub('', h)
    h = re.sub(r'<br\s*/?>', '<br>', h, flags=re.I)
    h = re.sub(r'<(author|date|re)>(.*?)</\1>', r'\2', h, flags=re.S)
    # Drop every other tag except <b>, <i>, <br> and the reference links made above.
    h = re.sub(r'<(?!/?(?:b|i|br)\b|a class="lref"|/a>)[^>]*>', '', h)
    h = h.replace('__', '')
    h = re.sub(r'(<br>\s*){2,}', '<br>', h).strip()
    h = re.sub(r'^(<br>\s*)+|(<br>\s*)+$', '', h)
    return h


def read(path):
    rows = defaultdict(list)
    with open(path, encoding='utf-8-sig') as f:
        for line in f:
            c = line.rstrip('\r\n').split('\t')
            if len(c) < 8:
                continue
            m = re.match(r'^([GH])(\d{1,5})([A-Za-z]?)$', c[0].strip())
            if not m:
                continue
            key = m.group(1) + str(int(m.group(2)))
            word, gloss, defn = c[3].strip(), c[6].strip(), c[7].strip()
            if not (gloss or defn):
                continue
            rows[key].append((c[1].split('=')[0].strip(), word, gloss, clean(defn)))
    return rows


def build():
    os.makedirs(OUT, exist_ok=True)
    groups = defaultdict(dict)
    total = 0
    for name in ('TBESG.txt', 'TBESH.txt'):
        for key, entries in read(os.path.join(SRC, name)).items():
            seen, parts = set(), []
            for ext, word, gloss, defn in entries:
                if ext in seen:
                    continue
                seen.add(ext)
                parts.append((word, gloss, defn))
            if len(parts) == 1:
                gloss, body = parts[0][1], parts[0][2]
            else:
                gloss = '; '.join(dict.fromkeys(p[1] for p in parts if p[1]))
                body = ''.join(f'<p class="lsense"><b>{html.escape(p[1] or p[0])}</b><br>{p[2]}</p>' for p in parts)
            groups[key[0] + str(int(key[1:]) // 100)][key] = [gloss, body]
            total += 1
    for g, d in groups.items():
        with open(os.path.join(OUT, g + '.json'), 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'{total} entries in {len(groups)} files, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    build()
