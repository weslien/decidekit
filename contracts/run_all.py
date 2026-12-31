#!/usr/bin/env python3
"""Run the Python reference and Rust contract suites from any working directory."""
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"


def run(command, **kwargs):
    print("+", " ".join(command), flush=True)
    subprocess.run(command, cwd=ROOT, check=True, **kwargs)


def main():
    environment = dict(os.environ)
    environment["PYTHONPATH"] = str(ROOT / "src") + os.pathsep + environment.get("PYTHONPATH", "")
    run([sys.executable, "-m", "unittest", "tests.test_contracts", "-v"], env=environment)
    run(["cargo", "run", "--manifest-path", str(ROOT / "rust/Cargo.toml"), "-p", "decidekit-core", "--bin", "contract_runner", "--", str(CONTRACTS)], env=environment)
    run(["cargo", "run", "--manifest-path", str(ROOT / "rust/Cargo.toml"), "-p", "decidekit-client", "--bin", "decision_runner", "--", str(CONTRACTS / "decisions")], env=environment)


if __name__ == "__main__":
    main()
