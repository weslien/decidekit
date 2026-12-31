#!/usr/bin/env python3
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CRATE = ROOT / "rust/bindings/wasm"
OUT = ROOT / "ui/pkg"
DIST = ROOT / "ui/dist"
subprocess.run([
    "wasm-pack", "build", str(CRATE), "--target", "web",
    "--out-dir", str(OUT), "--out-name", "decidekit_wasm",
], cwd=ROOT, check=True)
if DIST.exists():
    shutil.rmtree(DIST)
DIST.mkdir(parents=True)
for name in ["index.html", "controller.js", "decidekit-interview.js"]:
    shutil.copy2(ROOT / "ui" / name, DIST / name)
shutil.copytree(OUT, DIST / "pkg", dirs_exist_ok=True)
if "--test" in sys.argv:
    subprocess.run([sys.executable, str(ROOT / "ui/test_browser.py")], cwd=ROOT, check=True)
