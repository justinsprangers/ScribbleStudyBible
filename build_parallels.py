"""Build texts/parallels.json (Study panel → Gospels tab) from ../GospelParallels/pericopes.txt.

Edit the pericope table in the GospelParallels project, then run:  python build_parallels.py
Output: [{"t": title, "s": section, "n": note, "r": [Matthew, Mark, Luke, John]}], where each gospel is a
list of ranges [c1, v1, c2, v2] (empty if that gospel has no parallel).
"""
import json
import re
from pathlib import Path

HERE = Path(__file__).parent
SRC = HERE.parent / "GospelParallels" / "pericopes.txt"


def ranges(field):
    out = []
    for part in field.split(";"):
        part = part.strip().replace("–", "-")
        if not part:
            continue
        m = re.fullmatch(r"(\d+):(\d+)(?:-(?:(\d+):)?(\d+))?", part)
        if not m:
            raise ValueError(f"bad reference: {part!r}")
        c1, v1 = int(m.group(1)), int(m.group(2))
        c2 = int(m.group(3)) if m.group(3) else c1
        v2 = int(m.group(4)) if m.group(4) else v1
        out.append([c1, v1, c2, v2])
    return out


def main():
    items, section = [], ""
    for n, line in enumerate(SRC.read_text(encoding="utf-8-sig").splitlines(), 1):
        if line.startswith("## "):
            section = line[3:].strip()
            continue
        if not line.strip() or line.startswith("#"):
            continue
        cols = [c.strip() for c in line.split("|", 5)] + [""] * 6
        try:
            items.append({"t": cols[0], "s": section, "n": cols[5], "r": [ranges(cols[i]) for i in range(1, 5)]})
        except ValueError as e:
            raise SystemExit(f"pericopes.txt line {n}: {e}")
    out = HERE / "texts" / "parallels.json"
    out.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(items)} pericopes -> {out}")


if __name__ == "__main__":
    main()
