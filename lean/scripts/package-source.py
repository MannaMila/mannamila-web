"""Build the downloadable local edition with Python's standard library."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
archive = root / "dist" / "proof-notebook-source.zip"
archive.parent.mkdir(exist_ok=True)
sources = [
    ".gitignore", "LICENSE", "README.md", "package.json", "lean-toolchain",
    "server.mjs", "counterexample.mjs", "test.mjs", "recognize.swift",
    "interpret.swift", "public/index.html", "public/style.css", "public/app.mjs",
    "public/translate.mjs", "public/examples.json", "scripts/check-examples.mjs",
    "scripts/package-source.py", "scripts/build-classics.py", "proofs/Classics.lean",
    "public/notebook.mjs", "public/classics.json", "public/collection.mjs", "public/analytics.js",
]
with ZipFile(archive, "w", compression=ZIP_DEFLATED) as out:
    for name in sources:
        out.write(root / name, "proof-notebook/" + name)
print(archive)
