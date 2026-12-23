"""Run before every push: python release.py
Bumps VERSION in sw.js and writes a fingerprint of every app file into it. Installed copies only take an update when
every file matches its fingerprint, so a half-updated site can never replace a working version.
`python release.py --same` refreshes the fingerprints without bumping (for changes not pushed yet)."""
import hashlib, json, pathlib, re, sys

here = pathlib.Path(__file__).parent
sw = here / 'sw.js'
s = sw.read_bytes().decode('utf-8')
files = json.loads(re.search(r"const FILES = (\[[^\]]*\])", s).group(1).replace("'", '"'))
# Carriage returns are left out on both sides (Windows checkouts have them, GitHub Pages doesn't).
sums = {f: hashlib.sha256((here / ('index.html' if f == './' else f)).read_bytes().replace(b'\r', b'')).hexdigest()[:16] for f in files}
s, n = re.subn(r"const SUMS = \{[^}]*\};", lambda m: 'const SUMS = ' + json.dumps(sums) + ';', s)
assert n == 1, 'SUMS line not found in sw.js'
if '--same' not in sys.argv:
    s = re.sub(r"scribble-v(\d+)'", lambda m: f"scribble-v{int(m[1]) + 1}'", s, count=1)
sw.write_bytes(s.encode('utf-8'))
print(re.search(r"scribble-v\d+", s).group(0), len(sums), 'files')
