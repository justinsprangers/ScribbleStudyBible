"""Build the Septuagint word data for the Words tab's LXX switch (OT books only).

Source: Eliran Wong, LXX-Rahlfs-1935 (github.com/eliranwong/LXX-Rahlfs-1935), CC BY-NC-SA 4.0, a derivative
of the CATSS/CCAT morphologically analyzed LXX (University of Pennsylvania; TLG; Strong's numbers from David
Troidl's Open Scriptures Septuagint Project). NON-COMMERCIAL use only, and CCAT asks users to send its user
declaration: http://ccat.sas.upenn.edu/gopher/text/religion/biblical/lxxmorph/0-user-declaration.txt
Raw files go in data/lxxtag/ (gitignored); see the download list in SOURCES below.

Writes:
  texts/lxxwords/<BOOK>.json   same shape as texts/words: per chapter {verse: rows}, rows in Greek order:
                               [english gloss, order, greek, transliteration, morphology code, strongs]
  texts/lxxwords/parsing.json  morphology code -> description
  texts/lxxocc/G<n/100>.json   {"G26": [[book, chapter, verse], ...]} every LXX verse with that Strong's number
Verses are moved to English numbering with build_original.py's lxx_map (Psalms, Joel, Malachi, Jeremiah,
2 Esdras = Ezra-Nehemiah, Daniel 3); psalm titles fold into verse 1. Rahlfs' two-text books use Joshua B,
Judges B and Daniel Theodotion (as Brenton does). Additions (lettered verses like 9:2a, Greek Esther,
Prayer of Azariah) and the Apocrypha are left out: they have no English page to sit on.
Run: python build_lxx_words.py
"""
import json, os, re, unicodedata
from collections import defaultdict
from build_original import lxx_map, OT

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'data', 'lxxtag')
SOURCES = ['01_wordlist_unicode/text_accented.csv', '03a_morphology_with_JTauber_patches/patched_623693.csv',
           '07_StrongNumber/final_Strongs.csv', '06_English_gloss/beta.csv', '08_versification/001_verse_c_modified_KEEP.csv',
           '03b_descriptions_on_morphology_codes/code_description_dictionary_entries.csv']

# Rahlfs book -> the API code lxx_map expects (it then maps to the BSB book).
BOOK = {'Gen': 'GEN', 'Exod': 'EXO', 'Lev': 'LEV', 'Num': 'NUM', 'Deut': 'DEU', 'JoshB': 'JOS', 'JudgB': 'JDG', 'Ruth': 'RUT',
        '1Sam': '1SA', '2Sam': '2SA', '1Kgs': '1KI', '2Kgs': '2KI', '1Chr': '1CH', '2Chr': '2CH', '2Esdr': 'EZR', 'Esth': 'ESG',
        'Ps': 'PSA', 'Prov': 'PRO', 'Eccl': 'ECC', 'Song': 'SNG', 'Job': 'JOB', 'Hos': 'HOS', 'Mic': 'MIC', 'Amos': 'AMO',
        'Joel': 'JOL', 'Jonah': 'JON', 'Obad': 'OBA', 'Nah': 'NAM', 'Hab': 'HAB', 'Zeph': 'ZEP', 'Hag': 'HAG', 'Zech': 'ZEC',
        'Mal': 'MAL', 'Isa': 'ISA', 'Jer': 'JER', 'Lam': 'LAM', 'Ezek': 'EZK', 'DanTh': 'DAG'}

TR = dict(zip('αβγδεζηθικλμνξοπρστυφχψωςϲ', ['a', 'b', 'g', 'd', 'e', 'z', 'ē', 'th', 'i', 'k', 'l', 'm', 'n', 'x', 'o', 'p', 'r', 's', 't', 'y', 'ph', 'ch', 'ps', 'ō', 's', 's']))


def translit(w):
    """Simple SBL-style transliteration (rough breathing -> h, upsilon -> u in diphthongs)."""
    d = unicodedata.normalize('NFD', w)
    rough = '̔' in d
    base = ''.join(ch for ch in d if not unicodedata.combining(ch))
    out = ''
    for i, ch in enumerate(base):
        lo = ch.lower()
        t = TR.get(lo, ch if not ch.isalpha() else '')
        if lo == 'υ' and i and base[i - 1].lower() in 'αεηο':
            t = 'u'
        if lo == 'γ' and i + 1 < len(base) and base[i + 1].lower() in 'γκξχ':
            t = 'n'
        out += t.capitalize() if ch != lo and t else t
    if rough:
        out = ('H' + out[0].lower() + out[1:]) if out[:1].isupper() else 'h' + out
    return out


def col(name, i=1):
    with open(os.path.join(RAW, name), encoding='utf-8-sig') as f:
        return [line.rstrip('\r\n').split('\t')[i] if '\t' in line else '' for line in f]


def bsb_counts():
    """Verses per chapter in the BSB (texts/words has every OT verse) for folding psalm titles."""
    counts = {}
    for code in OT:
        d = json.load(open(os.path.join(HERE, 'texts', 'words', code + '.json'), encoding='utf-8'))
        counts[code] = [max(map(int, ch), default=0) for ch in d]
    return counts


def build():
    words = col('text_accented.csv', -1)   # a few lines lack the middle column: the word is always last
    morph, strongs, gloss = col('patched_623693.csv'), col('final_Strongs.csv'), col('beta.csv')
    starts = []
    with open(os.path.join(RAW, '001_verse_c_modified_KEEP.csv'), encoding='utf-8-sig') as f:
        for line in f:
            ref, n = line.rstrip('\r\n').split('\t')
            starts.append((ref, int(n) - 1))
    starts.append(('END', len(words)))

    order = {c: i for i, c in enumerate(OT)}
    out = defaultdict(lambda: defaultdict(dict))         # code -> (c, v) -> rows
    skipped = 0
    for (ref, a), (_, z) in zip(starts, starts[1:]):
        bk, c, v = ref.split('.')
        if bk not in BOOK or not v.isdigit():
            skipped += z - a
            continue
        m = lxx_map(BOOK[bk], int(c), int(v))
        if not m or m[0] not in order:
            skipped += z - a
            continue
        code, ec, ev = m
        rows = out[code].setdefault((ec, ev), [])
        for i in range(a, z):
            g = re.split(r';|<br>', gloss[i])[0].strip()
            s = strongs[i].strip()
            rows.append([g, len(rows), words[i], translit(words[i]), morph[i].strip(), s if re.fullmatch(r'G\d+', s) else ''])

    # Psalm titles: Rahlfs numbers them as verses, English Bibles fold them into verse 1.
    counts = bsb_counts()
    ps = out.get('PSA', {})
    fixed = {}
    for c in range(1, 151):
        vs = {v: r for (cc, v), r in ps.items() if cc == c}
        shift = max(vs, default=0) - (counts['PSA'][c - 1] if c - 1 < len(counts['PSA']) else 0)
        for v in sorted(vs):
            nv = max(1, v - shift) if shift > 0 else v
            rows = fixed.setdefault((c, nv), [])
            rows.extend([r[0], len(rows) + j, *r[2:]] for j, r in enumerate(vs[v]))
    out['PSA'] = fixed

    dst = os.path.join(HERE, 'texts', 'lxxwords')
    os.makedirs(dst, exist_ok=True)
    occ = defaultdict(list)
    total = 0
    for code in OT:
        n = len(counts[code])
        book = [dict() for _ in range(n)]
        for (c, v), rows in sorted(out.get(code, {}).items()):
            if 1 <= c <= n:
                book[c - 1][str(v)] = rows
                total += len(rows)
                for s in dict.fromkeys(r[5] for r in rows if r[5]):
                    occ[s].append([order[code], c, v])
        with open(os.path.join(dst, code + '.json'), 'w', encoding='utf-8') as f:
            json.dump(book, f, ensure_ascii=False, separators=(',', ':'))

    parsing = {}
    with open(os.path.join(RAW, 'code_description_dictionary_entries.csv'), encoding='utf-8-sig') as f:
        for line in f:
            p = line.rstrip('\r\n').split('\t')
            if len(p) >= 2:
                parsing[p[0]] = p[1]
    with open(os.path.join(dst, 'parsing.json'), 'w', encoding='utf-8') as f:
        json.dump(parsing, f, ensure_ascii=False, separators=(',', ':'))

    od = os.path.join(HERE, 'texts', 'lxxocc')
    os.makedirs(od, exist_ok=True)
    groups = defaultdict(dict)
    for s, lst in occ.items():
        groups['G' + str(int(s[1:]) // 100)][s] = lst
    for g, d in groups.items():
        with open(os.path.join(od, g + '.json'), 'w', encoding='utf-8') as f:
            json.dump(d, f, separators=(',', ':'))
    size = lambda d: sum(os.path.getsize(os.path.join(d, x)) for x in os.listdir(d)) / 1e6
    print(f'{total} words in OT books ({skipped} in additions/Apocrypha left out); {len(occ)} Strong\'s numbers; '
          f'lxxwords {size(dst):.1f} MB, lxxocc {size(od):.1f} MB; {len(parsing)} parsing codes')


if __name__ == '__main__':
    build()
