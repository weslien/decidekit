# Decidekit static decision terminal

**Live site:** <https://weslien.github.io/decidekit/>

A retro-modern, static browser demo of the Decidekit interview contract. It combines a persistent WebGPU raster, animated ASCII, stark phosphor/orange/paper contrasts, and a real dependent decision flow. Seven model-question stages lead to a non-question review screen; every prior answer is included in the next scoring context.

![Completed decision flow](screenshots/04-result.png)

## What the demo actually does

- **Dependent decisions:** goal → datasource → filter → shape → version contract → row limit → execution → review. Valid options change with earlier answers. Backtracking clears dependent answers, and manual selections require explicit confirmation.
- **Local decision model:** `TinyGPU-1` runs real WGSL compute passes for a 16-feature, 8-hidden-unit tanh scorer and softmax. `TinyCPU-1` is the labeled equivalent fallback. These are hand-weighted demonstration parameters, **not Clef or production model weights**.
- **Optional SystemOne:** an endpoint, model, and optional bearer token can be configured in the introduction panel. The Rust/WASM client validates `choice`, `noul`, and `score` answers. Configured endpoint errors are shown; there is no silent rules fallback.
- **Real local execution:** the compiled SQL runs against embedded CSV data in DuckDB-WASM. The default spend path materializes three rows (`43000`, `18000`, `8000`) with `CREATE TABLE AS`. This table exists only in the current browser tab: it is **not durable storage, an asynchronous backend job, or an external catalog write**. Preview mode only selects rows.
- **Accessible presentation:** keyboard-operable options, visible focus, reduced-motion rendering, optional sound, responsive two-column mobile stage map, and full context/SQL without nested clipping.

Suggestions never advance the interview by themselves. Completion is a separate explicit action.

## Privacy

Local mode keeps the intent, answers, schemas, and embedded rows on the device. Remote mode sends the displayed decision context to the configured endpoint: goal, ordered answers/history, current pipeline, datasource ID/version/schema, and valid option metadata. It does not send the embedded CSV rows. The optional token is sent as a bearer token only to that endpoint, which must allow browser CORS. DuckDB execution remains local in both modes.

## Build and preview

Requirements: Python 3.9+, Rust 1.89+, `wasm-pack`, and a modern browser with ES modules, WASM, and `DecompressionStream`. WebGPU is optional because the CPU path is explicit.

```bash
cd packages/decidekit
python3 website/build.py
python3 -m http.server 8000 --directory website/dist
```

Open <http://127.0.0.1:8000/>. Serve over HTTP rather than opening `index.html` through `file://`, because browsers restrict WASM and module loading from local files.

The build is self-contained. It compiles the Rust/WASM binding, verifies pinned DuckDB checksums, and copies all runtime assets and licenses from `website/vendor/duckdb/`; it does not depend on the sibling evroc workspace. No CDN, API key, COOP/COEP, or special gzip response header is required for local mode.

## Browser verification

Install Playwright Chromium if needed, then run:

```bash
python3 -m playwright install chromium
PYTHONUNBUFFERED=1 python3 website/build.py --test
```

The suite covers:

- WebGPU raster/model boot, probabilities summing to one, and zero external HTTP requests in local mode.
- Ordered prior-decision context at every stage.
- Manual override, dependent-answer changes, and backtracking.
- Real DuckDB materialization with the expected three rows.
- Remote choice/noul/score responses, bearer forwarding, history payloads, and preview output.
- A complete CPU-only flow with WebGPU disabled before boot.
- Reduced-motion renderer state and mobile document/stage/context bounds.

Screenshots are written to `website/screenshots/`. The loopback SystemOne server in `test_server.py` is test-only and is not copied into the static release.

## Publish statically

```bash
python3 website/build.py --pages
```

This creates `docs/` with `.nojekyll`, ready for GitHub Pages “Deploy from a branch” using the `/docs` folder, or for upload to any static host. Generated `docs/` is the publishable artifact; edit `website/` source instead. `website/dist/` and `website/pkg/` are local ignored build outputs.

## Source map

- `flow.js`: embedded data, dependent options, context construction, backtracking, pipeline nodes, and SQL compilation.
- `model.js`, `gpu-device.js`: shared WebGPU device, WGSL scorer, and labeled CPU fallback.
- `gpu.js`, `ascii.js`: persistent raster and ASCII animation layers.
- `duckdb.js`: lazy self-hosted DuckDB-WASM loading, browser-side gzip decompression, and query execution.
- `app.js`, `index.html`, `styles.css`: Rust/WASM interview wiring, review/apply controls, and responsive terminal UI.
- `build.py`: reproducible static `dist/` and GitHub Pages `docs/` builds.

DuckDB-WASM 1.33.1-dev57.0 reports DuckDB v1.5.4 and bundles Apache Arrow 17.0.0. See `vendor/duckdb/THIRD-PARTY-NOTICES.md` and `vendor/duckdb/licenses/`.
