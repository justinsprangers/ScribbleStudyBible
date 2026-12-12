"""Build the Bible dictionary (Study panel → People & places) from the Theographic Bible Metadata
(Robert Rouse, github.com/robertrouse/theographic-bible-metadata, CC BY-SA 4.0), which includes Easton's Bible
Dictionary (1897, public domain) and place coordinates (OpenBible.info, CC BY).
Raw files go in data/theo/ (gitignored): easton.json, people.json, places.json, verses.json from its json/ folder.

Writes texts/dict/ (CC BY-SA 4.0, see texts/dict/LICENSE.md):
  index.json          [[key, label, kind, verseCount], ...]  kind: p person, l place, e dictionary term
  e/<a-z|_>.json      {key: entry}   person {n, aka, g, y, rel: {father: [[key, name]], ...}, vs, d}
                                      place {n, ty, lat, lon, note, vs, d}   term {n, d}
                      vs = "b.c.v,b.c.v,..." (book index, chapter and verse 1-based); d = Easton's html (refs are
                      <a class="lref" data-r="b.c.v">)
  v/<BOOK>.json       per chapter {verse: [keys of people and places named in it]}
Run: python build_dictionary.py
"""
import html, json, re
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / 'data' / 'theo'
DST = HERE / 'texts' / 'dict'
OSIS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer '
        'Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal '
        'Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split()
OI = {o.lower(): i for i, o in enumerate(OSIS)}


def load(name):
    return [r['fields'] | {'_id': r['id']} for r in json.load(open(RAW / f'{name}.json', encoding='utf-8'))]


def osis(ref):
    m = re.match(r'(\w+)\.(\d+)\.(\d+)', ref or '')
    if not m or m.group(1).lower() not in OI: return None
    return f'{OI[m.group(1).lower()]}.{m.group(2)}.{m.group(3)}'


def md_html(s):
    s = html.escape(s, quote=False)
    def link(m):
        r = osis(m.group(2).split('#')[-1])
        return f'<a class="lref" data-r="{r}">{m.group(1)}</a>' if r else m.group(1)
    s = re.sub(r'\[([^\]]+)\]\(([^)]*)\)', link, s)
    s = re.sub(r'(?<!\w)_([^_]+)_(?!\w)', r'<i>\1</i>', s)
    return '<p>' + re.sub(r'\n\s*\n', '</p><p>', s.strip()).replace('\n', ' ') + '</p>'


def as_list(v):
    if isinstance(v, list): return v
    if isinstance(v, str) and v.startswith('['):
        return re.findall(r"'(rec\w+)'", v)
    return []


def main():
    codes = [m.group(1) for m in re.finditer(r'"code":"([1-3A-Z]{3})"', (HERE / 'bible.js').read_text(encoding='utf-8'))]
    verses, people, places, easton = load('verses'), load('people'), load('places'), load('easton')
    vref = {v['_id']: osis(v.get('osisRef')) for v in verses}
    eas = {e['_id']: e for e in easton}
    pkey = {p['_id']: 'p:' + p['slug'] for p in people if p.get('slug')}
    lkey = {l['_id']: 'l:' + l['slug'] for l in places if l.get('slug')}
    pname = {p['_id']: p.get('displayTitle') or p.get('name') for p in people}
    entries, index = {}, []

    def easton_html(ids):
        return ''.join(md_html(eas[i]['dictText']) for i in ids if i in eas and eas[i].get('dictText'))

    def refs(ids):
        rs = sorted({vref.get(i) for i in ids} - {None}, key=lambda r: tuple(map(int, r.split('.'))))
        return ','.join(rs)

    for p in people:
        if p['_id'] not in pkey: continue
        rel = {}
        for k in ('father', 'mother', 'partners', 'children', 'siblings'):
            ids = as_list(p.get(k))
            if ids: rel[k] = [[pkey[i], pname[i]] for i in ids if i in pkey]
        y = [p.get('birthYear'), p.get('deathYear')]
        e = {'n': p.get('displayTitle') or p['name'], 'g': p.get('gender', ''), 'vs': refs(as_list(p.get('verses'))),
             'd': easton_html(as_list(p.get('eastons')))}
        if p.get('alsoCalled'): e['aka'] = p['alsoCalled']
        if any(y): e['y'] = y
        if rel: e['rel'] = rel
        entries[pkey[p['_id']]] = e
        index.append([pkey[p['_id']], e['n'], 'p', int(p.get('verseCount') or 0)])
    for l in places:
        if l['_id'] not in lkey: continue
        lat, lon = l.get('latitude') or l.get('openBibleLat'), l.get('longitude') or l.get('openBibleLong')
        e = {'n': l.get('displayTitle') or l.get('kjvName'), 'ty': ' · '.join(x for x in (l.get('featureType'), l.get('featureSubType')) if x),
             'vs': refs(as_list(l.get('verses'))), 'd': easton_html(as_list(l.get('eastons')))}
        if lat and lon: e['lat'], e['lon'] = round(float(lat), 4), round(float(lon), 4)
        if l.get('comment'): e['note'] = l['comment']
        entries[lkey[l['_id']]] = e
        index.append([lkey[l['_id']], e['n'], 'l', int(l.get('verseCount') or 0)])
    # Every Easton's article not already shown under a person or place.
    used = {i for x in people + places for i in as_list(x.get('eastons'))}
    for t in easton:
        if t['_id'] in used or not t.get('dictText'): continue
        k = 'e:' + t.get('termID', t['_id'])
        if k in entries:  # same term split into several articles: append
            entries[k]['d'] += md_html(t['dictText']); continue
        entries[k] = {'n': t.get('termLabel', ''), 'd': md_html(t['dictText'])}
        index.append([k, entries[k]['n'], 'e', 0])

    shard = lambda k: (re.sub(r'[^a-z]', '', k.split(':', 1)[1].lower())[:1] or '_')
    groups = defaultdict(dict)
    for k, e in entries.items(): groups[shard(k)][k] = e
    (DST / 'e').mkdir(parents=True, exist_ok=True)
    (DST / 'v').mkdir(parents=True, exist_ok=True)
    for g, d in groups.items():
        (DST / 'e' / f'{g}.json').write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    index.sort(key=lambda r: (r[1].lower(), -r[3]))
    (DST / 'index.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

    per = defaultdict(lambda: defaultdict(dict))
    for v in verses:
        r = osis(v.get('osisRef'))
        if not r: continue
        b, c, n = map(int, r.split('.'))
        ks = [pkey[i] for i in v.get('people', []) if i in pkey] + [lkey[i] for i in v.get('places', []) if i in lkey]
        if ks: per[b][c][str(n)] = list(dict.fromkeys(ks))
    for b, code in enumerate(codes):
        chs = [per[b].get(c, {}) for c in range(1, max(per[b], default=0) + 1)]
        (DST / 'v' / f'{code}.json').write_text(json.dumps(chs, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    size = sum(f.stat().st_size for f in DST.rglob('*.json')) / 1e6
    kinds = defaultdict(int)
    for r in index: kinds[r[2]] += 1
    print(f'{len(index)} entries ({dict(kinds)}), {size:.1f} MB')


if __name__ == '__main__':
    main()
