# Decidekit

**Live static terminal:** <https://weslien.github.io/decidekit/>

A small, dependency-free Python library for **typed decisions and human-confirmed interviews** against **any SystemOne/Jev-compatible endpoint**. It includes a decision client, a constrained interview state machine, an in-memory session store, tests, and agent skills.

- Any endpoint URL and model ID; optional bearer token and custom headers.
- `choice`, `noul`, and `score` response validation.
- Suggestions never advance state or execute work by themselves.
- Dynamic valid options, backtracking, journaling, and idempotent completion.
- Explicit rules preview only; configured endpoint failures never fall back silently.
- Python 3.9+, standard library only.

## Install and test

```bash
python3 -m pip install -e .
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

## Endpoint setup

```bash
export SYSTEMONE_URL='https://any-gateway.example/v1/systemone'
export SYSTEMONE_MODEL='any-model-id'
export SYSTEMONE_TOKEN='<token-if-required>'
```

`SYSTEMONE_URL` is the full decision endpoint, not a chat-completions URL. Capability discovery accepts `decisions`, `systemone`, or `jev`. A gateway without `/v1/models` can still be used through `decide()`; capability discovery is optional. Custom headers and an injectable transport support other gateways.

## Compact example

```python
from decidekit import Interview, Option, Step, SystemOneClient

client = SystemOneClient(
    "https://any-gateway.example/v1/systemone",
    "any-model-id",
    token="token-from-environment",
)
steps = [
    Step("goal", {"type": "choice", "instructions": "What should we analyze?"},
         [Option("spend", "Spend", "SUM(spent)"), Option("status", "Status", "COUNT(*)")]),
    Step("filter", {"type": "choice", "instructions": "Which rows?"},
         [Option("open", "Open", "approval != Approved"), Option("pending", "Pending", "approval = Pending")]),
]
interview = Interview(steps, client=client)
created = interview.create("Show pending spend")
session_id = created["session"].id

# A suggestion is only a suggestion. The application asks the user before answering.
print(created["question"]["suggestion"])
current = interview.answer(session_id, "spend")  # explicit user confirmation
current = interview.answer(session_id, "pending")
result = interview.complete(session_id, lambda session: {"definition": session.answers, "executed": False})
```

Run the interactive example:

```bash
# Connected endpoint
python3 examples/pipeline_interview.py

# Explicit offline rules preview (not Clef)
python3 examples/pipeline_interview.py --allow-rules

# Demo-only automatic confirmation
python3 examples/pipeline_interview.py --allow-rules --yes
```

## Decision contract

Requests use `{model, state, questions}`. Choice criteria map option IDs to descriptions. Noul returns a probability; score returns an expected level and optional probabilities. Local `options` used to map score IDs and `true_id` / `false_id` used to map noul IDs are removed from the wire payload because some gateways reject them.

Responses are validated before use. Unknown choice IDs, invalid probabilities, missing answers, and out-of-state suggestions are rejected. See `skills/decidekit/references/endpoint-contract.md`.

## Interview guarantees

- Options can be static or computed from current session metadata/schema.
- `answer()` is the only normal transition; suggestions do not mutate answers.
- `back()` clears dependent answers and asks for fresh confirmation.
- `complete()` requires every step and is idempotent. Completion callbacks must also be idempotent because the store and callback are not a distributed transaction.
- `MemoryStore` is thread-safe and interchangeable with a custom durable `load()` / `save()` store.
- With no client, rules require `allow_rules=True` or an explicit selector. A configured client failure is never replaced silently by rules.


## Rust core and end-to-end distributions

The repository includes a Rust 1.89+ workspace under `rust/` and language-neutral fixtures under `contracts/`. The deterministic core, async SystemOne HTTP client, PyO3 and N-API bindings, WASM binding, and accessible browser Web Component are implemented. The published Python API remains available alongside them.

```bash
# Native core, client, and Python binding tests
cargo test --manifest-path rust/Cargo.toml -p decidekit-core -p decidekit-client -p decidekit-python
cargo check --manifest-path rust/Cargo.toml --workspace

# Shared Python and Rust fixture runners, including real loopback HTTP
python3 contracts/run_all.py

# Node native module and tests
python3 rust/bindings/node/build.py --test

# WASM tests and the offline/connected/mobile browser flows
wasm-pack test --headless --chrome rust/bindings/wasm
python3 ui/build.py --test
```

See `rust/README.md`, `contracts/README.md`, `rust/bindings/python/README.md`, `rust/bindings/node/README.md`, `rust/bindings/wasm/README.md`, and `ui/README.md` for APIs, platform notes, and build commands. Generated `rust/target`, `ui/pkg`, `ui/dist`, and the Node `.node` binary are ignored; build them with the commands above.

## Static WebGPU decision terminal

[`website/`](website/README.md) is a self-contained retro-modern static demo with animated ASCII/raster layers, seven dependent model-question stages plus review, manual overrides, backtracking, and real DuckDB-WASM execution on embedded rows. `TinyGPU-1` runs local WGSL compute with a labeled `TinyCPU-1` fallback; its hand-weighted demo parameters are not Clef weights. Optional remote SystemOne scoring is explicitly configured and never falls back silently.

```bash
# Build, then run the WebGPU/CPU, context, override, remote, reduced-motion, and mobile checks
PYTHONUNBUFFERED=1 python3 website/build.py --test

# Preview locally
python3 -m http.server 8000 --directory website/dist

# Generate the static GitHub Pages artifact in docs/
python3 website/build.py --pages
```

The default flow materializes a browser-session table, not durable external storage. All runtime assets are vendored and checksum-verified; local mode needs no CDN or credentials. See the [website guide](website/README.md) for privacy, hosting, and verification details.

## Agent skills

Read **[AGENTS.md](AGENTS.md)** and **[skills/decidekit/SKILL.md](skills/decidekit/SKILL.md)** for design, security, troubleshooting, and evaluation checklists. The short version: constrain options, minimize state, validate suggestions, require confirmation, journal overrides, and measure real usage.

## License and scope

Apache-2.0; see `LICENSE` and `NOTICE`. No model weights, provider credentials, or provider-specific deployment configuration are included. This is an independent implementation of the decision-request pattern, not a model or an endorsement.

Repository: `https://github.com/weslien/decidekit`
