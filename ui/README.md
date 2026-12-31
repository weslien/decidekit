# Decidekit browser UI

An accessible Web Component and demo built on the Rust WASM interview core and async SystemOne client. It supports connected endpoints and an explicitly labeled offline rules mode.

## Build

```bash
python3 ui/build.py
python3 -m http.server 8765 --directory ui/dist
# open http://127.0.0.1:8765/
```

`build.py` runs `wasm-pack build --target web` and assembles `ui/dist/` with the component, controller, demo page, and WASM package.

## Test

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
python3 ui/build.py --test
```

The browser suite runs:

- A complete offline-rules interview.
- A complete interview through a CORS-enabled mock SystemOne HTTP endpoint, including bearer authentication.
- A mobile viewport check for page-level horizontal overflow.

## Architecture

`controller.js` computes each decision context, awaits the async provider, and injects the validated suggestion into `WasmInterview` immediately before the corresponding core transition. This keeps network activity out of the deterministic Rust state machine while preserving one implementation across Python, Node, and WASM.

`decidekit-interview.js` is a dependency-free Web Component with shadow DOM, native radio controls and buttons, visible focus styles, progress semantics, error alerts, probability displays, and short option-example tables. Connected mode requires endpoint CORS. Tokens are entered only in the demo form and are not logged or persisted.

## Files

- `controller.js`: async provider and transition sequencing.
- `decidekit-interview.js`: accessible component and rendering.
- `index.html`: fictional onboarding example with short data examples.
- `build.py`: WASM and static distribution build.
- `test_server.py`: static server and mock SystemOne endpoint.
- `test_browser.py`: offline, connected, and mobile browser verification.

## Verified flows and screenshots

The browser suite passes offline rules, connected HTTP with bearer authentication, and mobile layout. It also verifies that form values survive the initial render and retry. Screenshots are in `ui/screenshots/`:

- `offline-interview.png`
- `connected-interview.png`
- `review-offline.png`
- `mobile-interview.png`

All four received blocking-issue-only vision reviews with no blocking issues.
