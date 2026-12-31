# Decidekit Rust workspace

Rust 1.89+ is required by the locked dependency set. The published Python package remains available and unchanged.

## Implemented

- `crates/decidekit-core`: deterministic types, validated suggestions, dynamic options, explicit answers, backtracking, idempotent completion, and provider/store traits.
- `crates/decidekit-client`: async SystemOne HTTP client with native `reqwest`/`rustls` and browser `gloo-net` transports, capabilities, custom headers, bearer tokens, and choice/noul/score normalization.
- `bindings/python`: PyO3 `RustInterview` and `RustSystemOneClient`, with dictionary inputs/outputs and GIL release during network calls.
- `bindings/node`: N-API `NodeInterview` and async `SystemOneClient`, plus a JavaScript async wrapper and TypeScript declarations.
- `bindings/wasm`: `WasmInterview` and `WasmSystemOneClient`, using browser JSON objects and fresh suggestion injection.
- `ui/`: an accessible Web Component and demo with connected and offline-rules modes.
- `contracts/`: shared interview and decision fixtures, JSON Schema, and Python/Rust runners.

## Build and test

```bash
cargo test --manifest-path rust/Cargo.toml -p decidekit-core -p decidekit-client -p decidekit-python
cargo check --manifest-path rust/Cargo.toml --workspace
python3 contracts/run_all.py
python3 rust/bindings/node/build.py --test
wasm-pack test --headless --chrome rust/bindings/wasm
python3 ui/build.py --test
```

Native tests use explicit packages so N-API’s runtime-resolved symbols are left to the Node build script. `cargo check --workspace` checks every native target without linking them.

## Platform notes

- WASM uses UUID’s `js` randomness feature and `js_sys::Date::now()` for timestamps.
- N-API methods are exposed to JavaScript in camelCase (`setSuggestion`, `askWithOptions`).
- The Node build script adds macOS `-undefined dynamic_lookup` and uses the host deployment target.
- macOS interpreter-linked tests may need `PYO3_PYTHON` and an rpath to `PYTHONFRAMEWORKPREFIX`; see `bindings/python/README.md`.
- Browser connected mode requires endpoint CORS. Offline rules are explicitly labeled and never represented as Clef.
