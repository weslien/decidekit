# Decidekit static decision terminal

**Live site:** <https://weslien.github.io/decidekit/>

![DECIDEKIT // CONTEXT IS THE INTERFACE](../assets/readme-banner.svg)

A retro-modern, static browser demo of the Decidekit interview contract. It combines a persistent WebGPU raster, animated ASCII, stark phosphor/orange/paper contrasts, and a real dependent decision flow. Seven model-question stages lead to a non-question review screen; every prior answer is included in the next scoring context.

![Completed decision flow](screenshots/04-result.png)

## What the demo actually does

- **Dependent decisions:** goal → datasource → filter → shape → version contract → row limit → execution → review. Valid options change with earlier answers. Backtracking clears dependent answers, and manual selections require explicit confirmation.
- **Local decision model:** `TinyGPU-1` runs real WGSL compute passes for a 16-feature, 8-hidden-unit tanh scorer and softmax. `TinyCPU-1` is the labeled equivalent fallback. These are hand-weighted demonstration parameters, **not Clef or production model weights**.
- **Optional SystemOne:** an endpoint, model, and optional bearer token can be configured in the introduction panel. The Rust/WASM client validates `choice`, `noul`, and `score` answers. Configured endpoint errors are shown; there is no silent rules fallback.
- **Real local execution:** the compiled SQL runs against embedded or custom CSV data in DuckDB-WASM. The default spend path materializes three rows (`43000`, `18000`, `8000`) with `CREATE TABLE AS`. This table exists only in the current browser tab: it is **not durable storage, an asynchronous backend job, or an external catalog write**. Preview mode only selects rows.
- **Accessible presentation:** keyboard-operable options, visible focus, reduced-motion rendering, optional sound, responsive two-column mobile stage map, and full context/SQL without nested clipping.

Suggestions never advance the interview by themselves. Completion is a separate explicit action.

## Privacy

Embedded and local-file data stays in the tab. A custom URL is fetched only after explicit Add, with credentials omitted; its host receives that URL request, so do not embed secrets in the query string. Remote SystemOne mode sends goal, ordered answers/history, pipeline, generic datasource ID/table/version/row count/origin type/schema, and valid option metadata. It does not receive CSV text, sample rows, custom filenames, or source URLs. The optional token is sent as a bearer token only to the configured CORS-enabled endpoint. DuckDB execution remains local in both modes.

## Data sources and custom CSVs

The **ACTIVE DATA** panel shows the exact input table, origin, row count, DuckDB types, and up to three actual source rows. **SOURCE PREVIEW** is input data; **ILLUSTRATIVE EXAMPLE** is not query input. Result metadata separates input rows from output rows. The collapsible **DATA LIBRARY** remains available throughout the flow.

### Embedded fictional sources

| ID | Rows | Compatible goals | Contents |
|---|---:|---|---|
| `metrics` | 7 | spend, budget, status, rows | Customer budget, spend, stage, owner, approval, and due dates |
| `onboarding` | 4 | status, rows | Customer onboarding stage, owner, approval, and due dates |
| `plans` | 4 | status, rows | Customer plan, region, seats, monthly cost, and approval |
| `expenses` | 4 | spend, status, rows | A second spend dataset with different totals |
| `telemetry` | 2 | rows | Project, example flag, event type, and document ID |

### Add custom CSV data

Use **INSPECT + ADD LOCAL CSV** for a device file or **FETCH + ADD CORS CSV** for an http(s) URL. A fictional [region.csv](samples/region.csv) is included for both flows and is deployed at `./samples/region.csv`. HTTPS deployments require HTTPS dataset URLs under browser mixed-content rules; loopback HTTP is used only for testing. Adding is explicit; nothing is fetched merely by entering a URL. DuckDB-WASM inspects the real header, types, row count, and sample before adding the source. Actual columns become valid grouping options, and the compiled SQL names the custom table.

Compatibility rules are shown on every library card:

- **Spend:** `stage`, `approval`, and numeric `spent`.
- **Budget:** `customer`, `approval`, and numeric `budget`.
- **Status:** `customer` and `approval`.
- **Rows:** any nonempty CSV with at least one column.

Filter options are fixed presets (`approval != Approved`, `approval = Pending`, or all rows); custom sources do not infer a new filter language. **All rows** is always available. Custom grouping is schema-driven rather than limited to the embedded stage/customer columns.

Limits are **32 total sources, 5 MB per CSV, 10,000 rows, and 64 columns**. Invalid or empty inputs fail without adding a source. Custom sources can be removed individually. **Restart preserves them; reload clears them.** Nothing is written to localStorage or uploaded to a Decidekit server.

All library cards remain visible without an inner scroll region; the introduction itself scrolls. Local filenames and sanitized URL paths are shown only in the local data panel. Successful URL adds clear the input. Custom model-facing labels are generic (`Custom CSV 1`, `custom-1`, `custom_1`). URL query strings are omitted from labels and model context. Large option sets use the labeled `TinyCPU-1` fallback instead of failing.

### Verified custom examples

| Source | Path | Verified result |
|---|---|---|
| Local `local.csv` (`custom-1`) | spend → custom-1 → pending → actual `region` column → pinned → 100 → preview | US `500`, EU `200` from three input rows |
| CORS `remote.csv` (`custom-2`) | budget → custom-2 → all → actual `region` column → pinned → 100 → preview | EU `10000`, US `5000` from three input rows; remote payloads exclude rows, filenames, and URL query |

Custom examples intentionally override the preset grouping with `region`. Review screens label this explicitly: original intent remains model context, while confirmed options control SQL.

Screenshots: [data library](screenshots/13-data-library.png), [local custom result](screenshots/14-custom-local-result.png), [URL custom result](screenshots/15-custom-url-result.png), and [mobile library](screenshots/16-mobile-data-library.png).

## Example gallery

The introduction’s **EXAMPLE INTENTS** buttons load these goals without starting the interview or choosing answers. The static terminal does not enable the separate example CLI’s optional auto-answer policy; every option requires explicit confirmation. The paths below were run manually and verified against real DuckDB-WASM output.

| Preset and goal | Dependent path | Verified result |
|---|---|---|
| **Spend** — “Build and asynchronously materialize pending spend by stage. Allow compatible additive updates and keep 500 rows.” | metrics → pending → stage → auto → 500 → materialize | 3 rows: Security review `43000`, Implementation `18000`, Portal setup `8000`; browser-session table |
| **Budget** — “Summarize budget by customer across all metric rows. Pin the reviewed version and preview at most 100 rows.” | metrics → all → customer → pinned → 100 → preview | 7 customer totals, ordered from `75000` to `40000`; no table created |
| **Status** — “Count onboarding rows by approval. Use the onboarding status datasource, pin version 1, and preview at most 100 rows.” | onboarding → all → approval → pinned → 100 → preview | Pending `2`, Approved `1`, Not started `1`; no table created |
| **Rows** — “Extract raw customer onboarding telemetry events. Keep all rows, pin version 1, and preview at most 100 rows.” | telemetry → all → rows → pinned → 100 → preview | 2 raw events with four projected columns; no table created |

Screenshots: [budget](screenshots/09-example-budget.png), [approval counts](screenshots/10-example-status.png), and [raw telemetry](screenshots/11-example-rows.png). Editing the intent textarea clears the preset selection so custom goals are explicit.

## Build and preview

Requirements: Python 3.9+, Rust 1.89+, `wasm-pack`, and a modern browser with ES modules, WASM, and `DecompressionStream`. WebGPU is optional because the CPU path is explicit.

```bash
cd packages/decidekit
python3 website/build.py
python3 -m http.server 8000 --directory website/dist
```

Open <http://127.0.0.1:8000/>. Serve over HTTP rather than opening `index.html` through `file://`, because browsers restrict WASM and module loading from local files.

The build is self-contained. It compiles the Rust/WASM binding, verifies pinned DuckDB checksums, and copies all runtime assets and licenses from `website/vendor/duckdb/`; it does not depend on the sibling evroc workspace. No CDN, API key, COOP/COEP, or special gzip response header is required for embedded/local-file mode. A custom URL is fetched only from the user-entered host after explicit Add.

## Browser verification

Install Playwright Chromium if needed, then run:

```bash
python3 -m playwright install chromium
PYTHONUNBUFFERED=1 python3 website/build.py --test
```

The suite covers:

- WebGPU raster/model boot, probabilities summing to one, and zero external HTTP requests in embedded/local-file mode.
- All four intent presets plus manual budget, approval-count, and raw-telemetry flows with exact DuckDB results.
- Ordered prior-decision context at every stage.
- Five embedded sources plus local-file and CORS-url custom sources, actual-schema grouping, input/output metadata, removal, and reload clearing.
- Credential-free URL fetches, invalid-input handling, and local/remote payload checks proving custom rows, filenames, and URL queries are excluded.
- Manual override, dependent-answer changes, and backtracking.
- Real DuckDB materialization with the expected three rows.
- Remote choice/noul/score responses, bearer forwarding, history payloads, and preview output.
- A complete CPU-only flow with WebGPU disabled before boot.
- Reduced-motion renderer state and mobile document/stage/context bounds.
- Exact source-preview counts and result-table text, visible library cards, cleared URL inputs, intent-versus-plan notes, and labeled CPU scoring above eight options.

Screenshots are written to `website/screenshots/`. The loopback SystemOne server in `test_server.py` is test-only and is not copied into the static release.

## Publish statically

```bash
python3 website/build.py --pages
```

This creates `docs/` with `.nojekyll`, ready for GitHub Pages “Deploy from a branch” using the `/docs` folder, or for upload to any static host. Generated `docs/` is the publishable artifact; edit `website/` source instead. `website/dist/` and `website/pkg/` are local ignored build outputs.

## Source map

- `flow.js`: embedded/custom source metadata, dependent options, context construction, backtracking, pipeline nodes, and SQL compilation.
- `datasets.js`: bounded, credential-free CORS CSV fetching and source limits.
- `model.js`, `gpu-device.js`: shared WebGPU device, WGSL scorer, and labeled CPU fallback.
- `gpu.js`, `ascii.js`: persistent raster and ASCII animation layers.
- `duckdb.js`: lazy self-hosted DuckDB-WASM loading, browser-side gzip decompression, CSV schema inspection, and query execution.
- `app.js`, `index.html`, `styles.css`: Rust/WASM interview wiring, review/apply controls, and responsive terminal UI.
- `build.py`: reproducible static `dist/` and GitHub Pages `docs/` builds.

DuckDB-WASM 1.33.1-dev57.0 reports DuckDB v1.5.4 and bundles Apache Arrow 17.0.0. See `vendor/duckdb/THIRD-PARTY-NOTICES.md` and `vendor/duckdb/licenses/`.
