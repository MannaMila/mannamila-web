"""Compile the annotated collection and export its checked proof states.

Run with python3 scripts/build-classics.py /path/to/mathlib-workspace.
The chosen Lake workspace supplies the pinned Mathlib build and Lean toolchain.
"""
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
workspace = Path(sys.argv[1]).resolve()
lake = os.environ.get("LAKE", "lake")
source = (root / "proofs/Classics.lean").read_text()
header = source.partition("namespace ProofNotebook")[0]
entries = []
traces = {}
lines = [header.strip(), "namespace ProofNotebook"]
# Keep a physical line number for each instrumented tactic.
lines = "\n".join(lines).splitlines()
for block in source.split("--! ")[1:]:
    meta, *passages = block.split("--@ ")
    title, topic, technique, slug = meta.strip().split(" | ")
    rows = []
    for i, passage in enumerate(passages):
        annotation, body = passage.split("\n", 1)
        prose, label, explanation = annotation.split(" | ")
        code = body.split("\nend ProofNotebook")[0].rstrip().splitlines()
        if not code or re.search(r"\b(sorry|admit|axiom|unsafe)\b", "\n".join(code)):
            raise ValueError(slug)
        if i:
            indent = code[0][:len(code[0]) - len(code[0].lstrip())]
            lines.append(indent + "trace_state")
            traces[len(lines)] = (slug, i)
        lines.extend(code)
        rows.append(dict(source=prose,title=label,note=explanation,code=code))
    entries.append(dict(id=slug,name=title,topic=topic,method=technique,rows=rows,goals={}))
lines.append("end ProofNotebook")
by_id = {entry["id"]:entry for entry in entries}
assert len(by_id) == len(entries) == 30
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "Checked.lean"
    path.write_text("\n".join(lines) + "\n")
    run = subprocess.run([lake, "env", "lean", "--json", str(path)], cwd=workspace, text=True, capture_output=True)
    errors = []
    for line in run.stdout.splitlines():
        d=json.loads(line)
        if d.get("severity") in ("error", "warning"):
            errors.append(f'{d["pos"]["line"]}: {lines[d["pos"]["line"]-1]}\n{d["data"]}')
        if d.get("kind") == "trace" and d["pos"]["line"] in traces:
            slug,i=traces[d["pos"]["line"]]
            by_id[slug]["goals"][i]=d["data"]
    if run.returncode or errors:
        sys.exit("\n".join(errors) + run.stderr)
    assert all(len(e["goals"]) == len(e["rows"])-1 for e in entries)
version = (workspace/"lean-toolchain").read_text().strip().split(":v")[-1]
catalog = dict(lean=version,prelude=header.strip(),proofs=entries)
(root/"public/classics.json").write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+"\n")
print(f"Checked {len(entries)} proofs and {len(traces)} goal states in Lean {version}.")
