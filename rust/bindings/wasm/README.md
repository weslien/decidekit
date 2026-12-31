# Decidekit WASM binding

Browser-ready `WasmInterview` and `WasmSystemOneClient` bindings use JavaScript objects at the boundary and the same Rust core and async client as native distributions.

## Build and test

```bash
wasm-pack test --headless --chrome rust/bindings/wasm
python3 ui/build.py
```

`ui/build.py` produces `ui/pkg` and assembles `ui/dist` for static hosting. Generated directories are ignored.

## Platform notes

- UUID uses its `js` randomness feature for session IDs.
- Event timestamps use `js_sys::Date::now()` on WASM and `SystemTime` natively.
- Async client methods return promises; interview methods return JavaScript objects.
- Suggestions are injected with `setSuggestion` before each transition, allowing asynchronous fetch without putting I/O in the deterministic core.
- Connected browser requests require endpoint CORS.

The Chrome tests cover manual suggestion requirements, answer/back transitions, and endpoint validation. The UI suite additionally covers offline rules, connected HTTP with bearer authentication, and mobile layout.
