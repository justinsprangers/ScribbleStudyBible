"""Build texts/lemmas.json for searching by original word (Greek/Hebrew dictionary form or Strong's number):
[[id, lemma, transliteration, gloss, verse count], ...] for every Strong's number the app has occurrences for
(texts/strongs: Bible text; texts/lxxocc: Septuagint). Lemmas and glosses come from STEPBible's TBESG/TBESH
(CC BY 4.0, data/lex/, same files as build_lexicon.py). Run after build_words.py / build_lxx_words.py.
Run: python build_lemmas.py
"""
import json, re
from pathlib import Path

HERE = Path(__file__).resolve().parent


def have_ids():
    ids = {}
    for d in ('strongs', 'lxxocc'):
        for f in (HERE / 'texts' / d).glob('*.json'):
            for k, v in json.loads(f.read_text(encoding='utf-8')).items():
                rows = v['r'] if isinstance(v, dict) else v
                ids[k] = ids.get(k, 0) + len({tuple(r[:3]) for r in rows})
    return ids


def main():
    ids, out, seen = have_ids(), [], set()
    for name in ('TBESG.txt', 'TBESH.txt'):
        for line in (HERE / 'data' / 'lex' / name).read_text(encoding='utf-8').splitlines():
            c = line.split('\t')
            if len(c) < 7 or not re.match(r'^[GH]\d{4}', c[0]): continue
            sid = c[0][0] + str(int(c[0][1:5]))
            if sid in seen or sid not in ids: continue
            seen.add(sid)
            out.append([sid, c[3].strip(), c[4].strip(), re.sub(r'<[^>]+>', '', c[6]).strip(), ids[sid]])
    (HERE / 'texts' / 'lemmas.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(out)} lemmas of {len(ids)} Strong\'s numbers in use; missing: {sorted(set(ids) - seen)[:10]}')


if __name__ == '__main__':
    main()
