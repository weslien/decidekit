# Decidekit

![DECIDEKIT // CONTEXT IS THE INTERFACE](assets/readme-banner.svg)

**Live static terminal:** <https://weslien.github.io/decidekit/>

**Repository:** <https://github.com/weslien/decidekit>

Decidekit is an endpoint-agnostic toolkit for **typed decisions and human-confirmed interviews** against SystemOne/Jev-compatible endpoints. The repository contains a dependency-free Python package, a deterministic Rust core, an async HTTP client, PyO3/N-API/WASM bindings, shared contract fixtures, an accessible Web Component, agent guidance, and a deployed static WebGPU demonstration.

Suggestions are constrained to current valid options. They never advance state or execute work by themselves. Confirmation is explicit by default; optional application policies may auto-answer eligible low-risk steps, but the example automation always stops before completion.

> **CHOICE → CONTEXT → CONFIRM → COMPUTE → COMMIT** // Suggestions never execute; confirmation is explicit by default.

## 01 // Repository map

| Part | Path | What it provides |
|---|---|---|
| Python package | [`src/decidekit/`](src/decidekit/) | `SystemOneClient`, `Interview`, `Option`, `Step`, `Session`, `MemoryStore`, and explicit rules selection; Python 3.9+, standard library only |
| Rust core and client | [`rust/crates/`](rust/crates/) | `decidekit-core` deterministic transitions and `decidekit-client` async native/browser HTTP; Rust 1.89+ |
| Language bindings | [`rust/bindings/`](rust/bindings/) | PyO3, N-API (`decidekit-node`, Node 18+), and WASM (`decidekit-wasm`) APIs |
| Shared contracts | [`contracts/`](contracts/) | Language-neutral interview/decision fixtures, JSON Schema, and Python/Rust runners with loopback HTTP coverage |
| Browser component | [`ui/`](ui/) | Accessible `<decidekit-interview>` Web Component and connected/offline demo |
| Static terminal | [`website/`](website/) | Retro-modern WebGPU/ASCII decision flow with embedded/custom CSV data and real DuckDB-WASM execution |
| Deployed static artifact | [`docs/`](docs/) | GitHub Pages site generated from `website/`; deployed from `main` → `/docs` with HTTPS enforced |
| Examples | [`examples/`](examples/) | Connected/rules interview plus an opt-in thresholded auto-answer policy with human fallback and review stop |
| Agent guidance | [`skills/decidekit/`](skills/decidekit/) and [`AGENTS.md`](AGENTS.md) | Integration, privacy, evaluation, troubleshooting, and release checklists |

## 02 // Live WebGPU decision terminal

[![Decidekit static decision terminal](website/screenshots/04-result.png)](https://weslien.github.io/decidekit/)

The [static terminal](website/README.md) provides an editable goal, seven dependent model-question stages, and a non-question review screen. Every prior answer is included in the next scoring context. It includes dynamic options, manual overrides, backtracking, explicit completion, animated ASCII and raster layers, reduced-motion rendering, and mobile layouts.

- `TinyGPU-1` runs real WGSL compute passes for a 16-feature, 8-hidden-unit tanh scorer and softmax. `TinyCPU-1` is the labeled equivalent fallback. **These are hand-weighted demonstration parameters, not Clef or production model weights.**
- Optional remote SystemOne scoring requires an explicitly configured endpoint and model. Endpoint errors remain visible; there is no silent rules fallback.
- Compiled SQL runs locally against embedded or custom CSV rows in DuckDB-WASM. The default materialized table is **browser-session storage only**, not durable storage, an asynchronous backend job, or an external catalog write.
- Embedded and local-file mode needs no CDN or credentials and makes no external HTTP requests. A custom URL is fetched only after explicit Add, with credentials omitted. Remote SystemOne mode sends decision context only to the configured endpoint; DuckDB execution remains local.
- DuckDB-WASM, workers, compressed engines, and licenses are vendored and checksum-verified. The build does not depend on the separate evroc workspace.

### Example gallery // four dependent flows

Use **EXAMPLE INTENTS** in the introduction to load a goal. Presets never auto-start or auto-answer; every option still requires review and explicit confirmation. The static terminal does not enable the separate example CLI’s optional auto-answer policy.

| Preset | Manual path through the dependent options | Verified DuckDB result |
|---|---|---|
| **01 // Spend** | metrics → pending → stage → auto → 500 → materialize | 3 stage rows: `43000`, `18000`, `8000` |
| **02 // Budget** | metrics → all → customer → pinned → 100 → preview | 7 customer rows; largest budget `75000` |
| **03 // Status** | onboarding → all → approval → pinned → 100 → preview | 3 approval rows: Pending `2`, Approved `1`, Not started `1` |
| **04 // Rows** | telemetry → all → rows → pinned → 100 → preview | 2 raw events with `project`, `example`, `event_type`, and `document_id` |

Screenshots: [spend](website/screenshots/04-result.png) · [budget](website/screenshots/09-example-budget.png) · [status](website/screenshots/10-example-status.png) · [raw rows](website/screenshots/11-example-rows.png).

### Data library and custom CSVs

The active-data panel identifies the exact input table, origin, row count, DuckDB schema, and sample rows; illustrative option examples are labeled separately. Five embedded fictional sources are included: metrics, onboarding, plans, expenses, and telemetry.

Add one or more custom `.csv` files from the device or an explicit http(s) CORS URL. HTTPS deployments require HTTPS dataset URLs under browser mixed-content rules. DuckDB inspects the actual schema before the source becomes selectable, and actual columns become valid grouping choices. Compatibility is explicit: spend needs `stage` + `approval` + numeric `spent`; budget needs `customer` + `approval` + numeric `budget`; status needs `customer` + `approval`; raw rows accept any CSV. Filter choices are fixed presets, with **All rows** always available.

Prototype limits are 32 total sources, 5 MB per CSV, 10,000 rows, and 64 columns. All library cards remain visible without an inner scroll region. Restart preserves custom sources; reload clears them. Successful URL adds clear the input; query strings are omitted from labels and context. Local files never leave the tab. URL hosts receive only the explicit fetch, with credentials omitted; avoid query secrets. SystemOne context contains generic custom IDs, schema, row counts, and origin type—not CSV text, sample rows, filenames, or source URLs. Review screens distinguish original intent from the confirmed options that control SQL. See the [data guide](website/README.md#data-sources-and-custom-csvs) for verified custom examples.

```bash
# Build and run WebGPU/CPU, embedded/custom CSV, privacy, override, remote, and mobile checks
PYTHONUNBUFFERED=1 python3 website/build.py --test

# Preview the generated site
python3 -m http.server 8000 --directory website/dist

# Regenerate the publishable docs/ artifact
python3 website/build.py --pages
```

Edit `website/`, not generated `docs/`. See the [website guide](website/README.md) for architecture, privacy, hosting, and verification details.

## 03 // Python quick start

```bash
python3 -m pip install -e .
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

The following compact flow uses the explicitly enabled, labeled offline rules preview so it runs without credentials. It is **not Clef** and must not be presented as a connected model:

```python
from decidekit import Interview, Option, Step

steps = [
    Step(
        "goal",
        {"type": "choice", "instructions": "What should we analyze?"},
        [Option("spend", "Spend", "SUM(spent)"), Option("status", "Status", "COUNT(*)")],
    ),
    Step(
        "filter",
        {"type": "choice", "instructions": "Which rows?"},
        [Option("open", "Open", "approval != Approved"), Option("pending", "Pending", "approval = Pending")],
    ),
]

interview = Interview(steps, allow_rules=True)  # explicit offline preview only
created = interview.create("Show pending spend")
session_id = created["session"].id

# A suggestion is only a suggestion. The application asks the user before answering.
print(created["question"]["suggestion"]["optionId"])
current = interview.answer(session_id, "spend")   # explicit human choice
current = interview.answer(session_id, "pending") # explicit human choice
result = interview.complete(
    session_id,
    lambda session: {"definition": session.answers, "executed": False},
)
print(result["result"])
```

The pure Python API uses `Session`, `Option`, and `Step` dataclasses. The separate PyO3 binding exposes dictionary-based `RustInterview` and `RustSystemOneClient` APIs; see [`rust/bindings/python/README.md`](rust/bindings/python/README.md).

### Connected endpoint

```bash
export SYSTEMONE_URL='https://any-gateway.example/v1/systemone'
export SYSTEMONE_MODEL='any-model-id'
export SYSTEMONE_TOKEN='<token-if-required>'
```

```python
import os
from decidekit import SystemOneClient

client = SystemOneClient(
    os.environ["SYSTEMONE_URL"],
    os.environ["SYSTEMONE_MODEL"],
    token=os.environ.get("SYSTEMONE_TOKEN"),
)
interview = Interview(steps, client=client)
```

`SYSTEMONE_URL` is the full decision endpoint, not a chat-completions URL. Optional capability discovery accepts `decisions`, `systemone`, or `jev`; a gateway without `/v1/models` can still be used through `decide()`. Custom headers and an injectable transport are supported.

Run the full interactive example:

```bash
# Connected endpoint
python3 examples/pipeline_interview.py

# Explicit offline rules preview (not Clef)
python3 examples/pipeline_interview.py --allow-rules

# Connected: auto-answer eligible suggestions at p >= 0.80, then stop at review
python3 examples/pipeline_interview.py --auto --threshold=0.8

# Only the filter step may auto-answer; other steps require human input
python3 examples/pipeline_interview.py --auto --threshold=0.8 --auto-step filter
```

### Optional thresholded automation

The `--auto` flag is an **application-layer example policy**, not a new core transition and not enabled by default. It reads the selected option’s normalized probability and auto-answers only when that value meets the inclusive threshold. Missing, non-numeric, non-finite, or out-of-range probabilities require human input. Rules previews are never auto-eligible, and configured endpoint errors remain errors.

`--auto-step` can be repeated to allowlist low-risk steps. Automatic confirmations are annotated in the session journal with actor `auto`, policy version, probability, threshold, model, request ID, reason, and timestamp. **Auto mode always stops at review and never calls `complete()` or executes a side effect.**

A threshold is not proof of calibration or correctness. Production policies should be step-scoped, audited, evaluated for false automation, and paired with separate explicit approval for completion and irreversible effects. The previous unconditional `--yes` demonstration flag has been removed.

## 04 // Decision contract and interview guarantees

- Requests use `{model, state, questions}`. Choice criteria map option IDs to descriptions; noul returns a probability; score returns an expected level and optional probabilities.
- Local `options` used to map score IDs and `true_id` / `false_id` used to map noul IDs are removed from the wire payload because some gateways reject them.
- Unknown choice IDs, malformed answers, invalid probabilities, missing answers, and out-of-state suggestions are rejected. See the [endpoint contract](skills/decidekit/references/endpoint-contract.md).
- Options can be static or computed from current session metadata/schema. Models rank only current valid options.
- `answer()` is the normal transition; suggestions do not mutate answers. `back()` clears dependent answers and requires fresh confirmation.
- `complete()` requires every step and is idempotent. Completion callbacks must also be idempotent because the store and callback are not a distributed transaction.
- `MemoryStore` is thread-safe and interchangeable with a custom durable `load()` / `save()` store. Production side effects need durable atomic storage and idempotency.
- With no client, rules require `allow_rules=True` or an explicit selector. A configured client failure is never replaced silently by rules.
- Minimize decision state. Send intent, answers, schemas, or result samples only with approval; do not include raw rows by default.

### Wire-contract examples

| Fixture | What to inspect |
|---|---|
| [`choice.json`](contracts/decisions/choice.json) | Choice ID normalization and probability validation |
| [`noul.json`](contracts/decisions/noul.json) | Probability-to-true/false option mapping and local ID removal |
| [`score.json`](contracts/decisions/score.json) | Score-index-to-option mapping and local options removal |
| [`invalid-choice.json`](contracts/decisions/invalid-choice.json) | Fail-closed HTTP 502 behavior for an unknown option |
| [`dynamic-options.json`](contracts/dynamic-options.json) | Options changing with current session state |
| [`backtracking.json`](contracts/backtracking.json) | Dependent-answer clearing and fresh confirmation |

## 05 // Dynamic options and backtracking

This runnable example uses the labeled offline rules preview only. The datasource options are computed from the previous answer, and going back clears both answers before a new path is confirmed:

```python
from decidekit import Interview, Option, Step

def datasource_options(session):
    if session.answers.get("goal") == "spend":
        return [Option("metrics", "Metrics", "versioned spend rows")]
    return [Option("onboarding", "Onboarding", "versioned status rows")]

steps = [
    Step("goal", {"type": "choice", "instructions": "Goal?"}, [
        Option("spend", "Spend", "SUM(spent)"),
        Option("status", "Status", "COUNT(*)"),
    ]),
    Step("datasource", {"type": "choice", "instructions": "Evidence?"}, datasource_options),
]

interview = Interview(steps, allow_rules=True)  # offline preview; not Clef
created = interview.create("Show a dependent choice")
session_id = created["session"].id

current = interview.answer(session_id, "spend")
assert [option.id for option in current["question"]["options"]] == ["metrics"]
interview.answer(session_id, "metrics")

current = interview.back(session_id, "goal")
assert current["session"].answers == {}

current = interview.answer(session_id, "status")
assert [option.id for option in current["question"]["options"]] == ["onboarding"]
interview.answer(session_id, "onboarding")

result = interview.complete(session_id)
assert result["session"].status == "completed"
assert interview.complete(session_id) == result  # idempotent completion
```

See the PyO3, Node, and WASM guides below for dictionary-based and asynchronous implementation examples.

## 06 // Build and verify every distribution

Requirements depend on the target: Python 3.9+, Rust 1.89+, Node 18+, `wasm-pack`, and Playwright Chromium for browser suites. The pure Python package itself has no runtime dependencies.

```bash
# Python tests
PYTHONPATH=src python3 -m unittest discover -s tests -v

# Shared Python/Rust fixtures, including real loopback HTTP
python3 contracts/run_all.py

# Native core, client, and Python binding tests
cargo test --manifest-path rust/Cargo.toml -p decidekit-core -p decidekit-client -p decidekit-python
cargo check --manifest-path rust/Cargo.toml --workspace

# Node native module and end-to-end tests
python3 rust/bindings/node/build.py --test

# WASM tests and accessible Web Component browser flows
wasm-pack test --headless --chrome rust/bindings/wasm
python3 ui/build.py --test

# Static WebGPU/CPU terminal and real DuckDB-WASM flows
PYTHONUNBUFFERED=1 python3 website/build.py --test
```

Native tests name explicit packages so N-API’s runtime-resolved symbols are left to the Node build script. Generated `rust/target`, `ui/pkg`, `ui/dist`, `website/pkg`, `website/dist`, and the Node `.node` binary are ignored; build them with the commands above.

Distribution guides:

- [`rust/README.md`](rust/README.md)
- [`contracts/README.md`](contracts/README.md)
- [`rust/bindings/python/README.md`](rust/bindings/python/README.md)
- [`rust/bindings/node/README.md`](rust/bindings/node/README.md)
- [`rust/bindings/wasm/README.md`](rust/bindings/wasm/README.md)
- [`ui/README.md`](ui/README.md)
- [`website/README.md`](website/README.md)

## 07 // Agent skills

Read **[AGENTS.md](AGENTS.md)** and **[skills/decidekit/SKILL.md](skills/decidekit/SKILL.md)** before designing an integration. The short version: constrain options, minimize state, validate suggestions, require confirmation, journal overrides, preserve configured-endpoint errors, and measure real usage.

## 08 // Scope and license

Apache-2.0; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Decidekit is an independent implementation of the decision-request pattern, not a provider model or endorsement. No provider credentials or provider model weights are included. The static terminal’s small hand-weighted demo scorer is included and explicitly labeled.

The static terminal is a demonstration, not an authenticated multi-user service. Connected browser modes require endpoint CORS, and production integrations still need durable session storage, idempotent side effects, appropriate privacy review, and their own authorization boundary.
