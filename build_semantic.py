"""Build semantic.bin + semantic.json for Scribble's "Meaning" search.

Each verse is embedded (turned into a 384-number vector that captures its meaning) together with its
neighbors and its section heading, using the same small model the app runs in the browser
(Xenova/bge-small-en-v1.5, quantized ONNX), so query and verse vectors match.

Run from this folder:  python build_semantic.py      (takes several minutes; needs bible.js)
Needs: python -m pip install onnxruntime tokenizers huggingface_hub numpy
The model (~34 MB) is downloaded once into the Hugging Face cache.
Output: semantic.bin  (int8 vectors, one per verse, in bible.js verse order)
        semantic.json (model name, dimension, scale, and the [book, chapter, verse] of each row)
"""
import html
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer

HERE = Path(__file__).resolve().parent
MODEL = "Xenova/bge-small-en-v1.5"
BATCH = 64
MAXLEN = 256


def verses():
    """Yield (b, c, v, text, heading) in bible.js order."""
    s = (HERE / "bible.js").read_text(encoding="utf-8")
    books = json.loads(s[s.index("=") + 1:s.rindex(";")])["books"]
    for b, bk in enumerate(books):
        for c, blocks in enumerate(bk["ch"]):
            head, cur = "", None
            rows = []
            for kind, h in blocks:
                if kind == "h":
                    head = html.unescape(re.sub(r"<[^>]+>", "", h))
                    continue
                for part in re.split(r'(?=<sup data-v=)', h):
                    m = re.match(r'<sup data-v="(\d+)">\d+</sup>', part)
                    t = html.unescape(re.sub(r"<[^>]+>", "", part[m.end():] if m else part)).strip()
                    if m:
                        cur = [b, c, int(m.group(1)), t, head]
                        rows.append(cur)
                    elif cur:
                        cur[3] += " " + t
            yield bk["name"], rows


def main():
    tok = Tokenizer.from_file(hf_hub_download(MODEL, "tokenizer.json"))
    tok.enable_truncation(MAXLEN)
    tok.enable_padding()
    sess = ort.InferenceSession(hf_hub_download(MODEL, "onnx/model_quantized.onnx"), providers=["CPUExecutionProvider"])
    inputs = {i.name for i in sess.get_inputs()}

    refs, texts = [], []
    for name, rows in verses():
        for i, (b, c, v, t, head) in enumerate(rows):
            prev = rows[i - 1][3] if i > 0 else ""
            nxt = rows[i + 1][3] if i + 1 < len(rows) else ""
            ctx = f"{name} {c + 1}. {head}. " if head else f"{name} {c + 1}. "
            texts.append(ctx + " ".join(x for x in (prev, t, nxt) if x))
            refs.append([b, c, v])
    print(f"{len(texts)} verses; embedding with {MODEL} ...", flush=True)

    out = np.zeros((len(texts), 384), dtype=np.float32)
    t0 = time.time()
    for i in range(0, len(texts), BATCH):
        enc = tok.encode_batch(texts[i:i + BATCH])
        feed = {"input_ids": np.array([e.ids for e in enc], dtype=np.int64),
                "attention_mask": np.array([e.attention_mask for e in enc], dtype=np.int64)}
        if "token_type_ids" in inputs:
            feed["token_type_ids"] = np.zeros_like(feed["input_ids"])
        hidden = sess.run(None, feed)[0]
        cls = hidden[:, 0, :]                                   # bge uses the [CLS] vector
        out[i:i + len(enc)] = cls / np.linalg.norm(cls, axis=1, keepdims=True)
        if (i // BATCH) % 40 == 0:
            done = i + len(enc)
            print(f"  {done}/{len(texts)}  {time.time() - t0:.0f}s", flush=True)

    scale = float(np.abs(out).max())
    q = np.clip(np.round(out / scale * 127), -127, 127).astype(np.int8)
    (HERE / "semantic.bin").write_bytes(q.tobytes())
    (HERE / "semantic.json").write_text(json.dumps(
        {"model": MODEL, "pooling": "cls", "query_prefix": "Represent this sentence for searching relevant passages: ",
         "dim": 384, "scale": scale, "count": len(refs), "refs": refs}, separators=(",", ":")), encoding="utf-8")
    print(f"done in {time.time() - t0:.0f}s: semantic.bin {q.nbytes / 1e6:.1f} MB")


if __name__ == "__main__":
    sys.exit(main())
