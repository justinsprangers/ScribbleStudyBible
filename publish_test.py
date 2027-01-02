"""Put the current version on the test site: python publish_test.py
Pushes the last commit to the GitHub repo ScribbleStudyBible-test. The real site only changes when you push this repo
as usual (GitHub Desktop: Push origin). First-time setup is in the README under "Test site"."""
import glob, os, pathlib, re, shutil, subprocess, sys

here = pathlib.Path(__file__).parent
URL = 'https://github.com/justinsprangers/ScribbleStudyBible-test.git'
desktop = glob.glob(os.path.expandvars(r'%LOCALAPPDATA%\GitHubDesktop\app-*\resources\app\git\cmd\git.exe'))
ver = lambda p: [int(n) for n in re.findall(r'\d+', re.search(r'app-([\d.]+)', p)[1])]
git = max(desktop, key=ver) if desktop else shutil.which('git')
if not git:
    sys.exit('git not found: install GitHub Desktop first.')
run = lambda *a: subprocess.run([git, *a], cwd=here, capture_output=True, text=True, encoding='utf-8')
if run('status', '--porcelain').stdout.strip():
    sys.exit('There are changes that are not committed yet. Commit them first, then run this again.')
version = re.search(r"scribble-v\d+", (here / 'sw.js').read_text(encoding='utf-8'))[0]
# The test repo is only a mirror of this one, so it is always overwritten.
r = run('push', '--force', URL, 'HEAD:refs/heads/main')
if r.returncode:
    sys.exit('The push failed:\n' + r.stderr)
print(f'{version} sent. In a minute or two: https://justinsprangers.github.io/ScribbleStudyBible-test/')
