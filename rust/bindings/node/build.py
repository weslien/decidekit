#!/usr/bin/env python3
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CRATE = ROOT / "rust/bindings/node"
WORKSPACE = ROOT / "rust/Cargo.toml"
environment = dict(os.environ)
if sys.platform == "darwin":
    environment.setdefault("MACOSX_DEPLOYMENT_TARGET", subprocess.check_output(["sw_vers", "-productVersion"], text=True).strip())
    environment["RUSTFLAGS"] = (environment.get("RUSTFLAGS", "") + " -C link-args=-Wl,-undefined,dynamic_lookup").strip()
subprocess.run(["cargo", "build", "--manifest-path", str(WORKSPACE), "-p", "decidekit-node"], cwd=ROOT, check=True, env=environment)
target = ROOT / "rust/target/debug"
candidates = [target / "libdecidekit_node.dylib", target / "libdecidekit_node.so", target / "decidekit_node.dll"]
source = next((path for path in candidates if path.exists()), None)
if source is None:
    raise SystemExit("built Node library was not found")
shutil.copy2(source, CRATE / "decidekit_node.node")
if "--test" in sys.argv:
    subprocess.run(["node", "--test", *map(str, sorted((CRATE / "tests").glob("*.test.mjs")))], cwd=CRATE, check=True)
