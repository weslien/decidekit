#!/usr/bin/env python3
import hashlib
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEBSITE = ROOT / "website"
DIST = WEBSITE / "dist"
PKG = WEBSITE / "pkg"
VENDOR = WEBSITE / "vendor/duckdb"

for line in (VENDOR / "SHA256SUMS").read_text().splitlines():
    expected, name = line.split(maxsplit=1)
    actual = hashlib.sha256((VENDOR / name).read_bytes()).hexdigest()
    if actual != expected:
        raise RuntimeError(f"DuckDB vendor checksum mismatch: {name}")

subprocess.run([
    "wasm-pack", "build", str(ROOT / "rust/bindings/wasm"), "--target", "web",
    "--out-dir", str(PKG), "--out-name", "decidekit_wasm",
], cwd=ROOT, check=True)
if DIST.exists():
    shutil.rmtree(DIST)
DIST.mkdir(parents=True)
for name in ["index.html", "styles.css", "app.js", "flow.js", "model.js", "gpu-device.js", "gpu.js", "ascii.js", "duckdb.js", "datasets.js"]:
    shutil.copy2(WEBSITE / name, DIST / name)
shutil.copytree(PKG, DIST / "pkg", dirs_exist_ok=True)
(DIST / "pkg/.gitignore").unlink(missing_ok=True)
duckdb_dist = DIST / "vendor/duckdb"
duckdb_dist.mkdir(parents=True)
for name in [
    "duckdb-bundle.mjs", "duckdb-browser-eh.worker.js", "duckdb-browser-mvp.worker.js",
    "duckdb-eh.wasm.gz", "duckdb-mvp.wasm.gz", "THIRD-PARTY-NOTICES.md", "VERSION.json",
    "SHA256SUMS", "README.md",
]:
    shutil.copy2(VENDOR / name, duckdb_dist / name)
shutil.copytree(VENDOR / "licenses", duckdb_dist / "licenses")
shutil.copytree(WEBSITE / "samples", DIST / "samples", dirs_exist_ok=True)
if "--pages" in sys.argv:
    pages = ROOT / "docs"
    if pages.exists():
        shutil.rmtree(pages)
    shutil.copytree(DIST, pages)
    (pages / ".nojekyll").touch()
if "--test" in sys.argv:
    subprocess.run([sys.executable, str(WEBSITE / "test_browser.py")], cwd=ROOT, check=True)
