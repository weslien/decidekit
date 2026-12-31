# Decidekit Rust workspace

Status: **initial scaffold**. Rust 1.89+ is required by the locked dependency set. The published Python package is unchanged.

## Implemented in this milestone

- `crates/decidekit-core`: deterministic question/session types and the human-confirmed interview state machine.
- `crates/decidekit-client`: endpoint configuration and SystemOne wire-shape helpers; HTTP transport is a later milestone.
- `bindings/python`: a PyO3 `RustInterview` binding with dictionary-based Python inputs/outputs.
- `contracts/`: language-neutral interview and decision fixtures plus runners.

Node and WASM bindings and the accessible UI are planned next; they are not claimed as complete.

## Commands

```bash
cargo test --manifest-path rust/Cargo.toml --workspace
cargo run --manifest-path rust/Cargo.toml -p decidekit-core --bin contract_runner -- contracts
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

The contract runner and Python reference tests execute the same fixtures. Timestamps are excluded from comparisons so results are deterministic across languages.
