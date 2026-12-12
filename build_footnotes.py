"""Build the BSB footnotes (public domain) for the app: texts/fn/<BOOK>.json = per chapter {verse: [html, ...]}.

Reads the same USFM as build.py (../BiblePDF/data/bsb_usfm/). Footnotes are kept OUT of bible.js on purpose:
markers inside the text would change line wrapping and move existing ink. The page marks verses that have a
footnote with a dot drawn outside the text flow; the Study panel's Parallel tab shows the notes.
Cross-references inside a note (\\ref Name|BOOK c:v\\ref*) become links: <a class="lref" data-r="book.chapter.verse">.
Run: python build_footnotes.py
"""
import html, json, os, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / 'BiblePDF' / 'data' / 'bsb_usfm'
DST = HERE / 'texts' / 'fn'


def book_codes():
    s = (HERE / 'bible.js').read_text(encoding='utf-8')
    return [m.group(1) for m in re.finditer(r'"code":"([1-3A-Z]{3})"', s)]


def note_html(raw, index):
    body = re.sub(r'^\s*\+\s*', '', raw)
    body = re.sub(r'\\fr\s+[\d:.\-–]+\s*', '', body)
    out, pos = [], 0
    for m in re.finditer(r'\\ref\s+(.*?)\|([1-3A-Z]{3})\s+(\d+):(\d+)[^\\]*\\ref\*', body):
        out.append(('t', body[pos:m.start()]))
        out.append(('r', m.group(1), m.group(2), int(m.group(3)), int(m.group(4))))
        pos = m.end()
    out.append(('t', body[pos:]))
    res = ''
    for part in out:
        if part[0] == 'r':
            _, label, code, c, v = part
            res += f'<a class="lref" data-r="{index[code]}.{c}.{v}">{html.escape(label.strip())}</a>' if code in index else html.escape(label)
            continue
        t = part[1]
        # \fqa / \fq = alternative wording (italic); \ft = plain text; drop other markers.
        segs = re.split(r'(\\f(?:qa|q|t|k|l|w|p|v)\*?\s?)', t)
        italic = False
        for s in segs:
            if re.fullmatch(r'\\f(?:qa|q)\s?', s): italic = True; continue
            if re.fullmatch(r'\\f\w+\*?\s?', s): italic = False; continue
            s = re.sub(r'\\\+?\w+\*?', '', s)
            if s: res += f'<i>{html.escape(s)}</i>' if italic else html.escape(s)
    res = re.sub(r'\s+', ' ', res).strip()
    return res.replace('</i><i>', '').replace(' ;', ';')


def main():
    codes = book_codes()
    index = {c: i for i, c in enumerate(codes)}
    DST.mkdir(parents=True, exist_ok=True)
    total = 0
    for code in codes:
        raw = (SRC / f'{code}.usfm').read_text(encoding='utf-8')
        chapters, c, v = [], 0, 0
        for line in raw.splitlines():
            m = re.match(r'\\c\s+(\d+)', line)
            if m:
                c = int(m.group(1))
                while len(chapters) < c: chapters.append({})
                continue
            for tok in re.finditer(r'\\v\s+(\d+)|\\f\s(.*?)\\f\*', line):
                if tok.group(1): v = int(tok.group(1)); continue
                body = tok.group(2)
                fr = re.search(r'\\fr\s+(\d+)[:.](\d+)', body)
                fc, fv = (int(fr.group(1)), int(fr.group(2))) if fr else (c, v)
                if fc != c or not fv: fv = v          # trust where the note sits over a stray \fr
                if not (c and fv): continue
                h = note_html(body, index)
                if h: chapters[c - 1].setdefault(str(fv), []).append(h); total += 1
        (DST / f'{code}.json').write_text(json.dumps(chapters, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    size = sum(f.stat().st_size for f in DST.glob('*.json')) / 1e3
    print(f'{total} footnotes in {len(codes)} books, {size:.0f} KB')


if __name__ == '__main__':
    main()
