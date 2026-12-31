# Agent quick start

Use this package when a workflow has **discrete, schema-valid options** and each transition requires a human or an explicit, audited policy. Do not use it to justify autonomous SQL generation, arbitrary file/network access, or unreviewed execution.

## Build a successful integration

1. **Configure the endpoint explicitly.** Set full `SYSTEMONE_URL`, model ID, and token only in the environment. Capability names may be `decisions`, `systemone`, or `jev`.
2. **Build options from current state.** Filter datasources, columns, and transitions by the latest schema. Never let the model invent IDs.
3. **Minimize decision state.** Send intent, answers, option metadata, and column names/types only when approved. Do not include raw rows by default.
4. **Validate every response.** Reject unknown options, malformed types, invalid probabilities, and stale states before display.
5. **Require explicit answers by default.** A suggestion never advances the session by itself. Any auto-answer policy must be opt-in, step-scoped, probability-validated, audited, and stop before completion or side effects. Record the selected option, source, and confirmation actor.
6. **Handle change and failure.** Re-review stale schemas, support backtracking, return endpoint errors, and never fall back silently.
7. **Make completion explicit and idempotent.** Pipelines, writes, and async runs happen only after review. Completion callbacks must be idempotent too.
8. **Test contract then reality.** Run mock tests first, then a small real-endpoint set. Measure acceptance, overrides, invalid suggestions, backtracks, latency, compile success, and run success.

## Commands

```bash
python3 -m pip install -e .
PYTHONPATH=src python3 -m unittest discover -s tests -v
python3 examples/pipeline_interview.py --allow-rules  # labeled offline preview
PYTHONPATH=src python3 examples/pipeline_interview.py --auto --threshold=0.8  # connected; stops at review
python3 contracts/run_all.py                       # Python + Rust + HTTP fixtures
python3 rust/bindings/node/build.py --test         # Node native module
python3 ui/build.py --test                         # WASM + browser UI
PYTHONUNBUFFERED=1 python3 website/build.py --test # Static WebGPU/CPU terminal
```

For static-site changes, also run `python3 website/build.py --pages` and inspect the generated `docs/` artifact. Verify embedded and custom CSV flows, actual input/schema display, credential-free URL loading, and that model payloads exclude custom rows, filenames, and URL queries. The terminal's TinyGPU/TinyCPU weights are demo parameters, not Clef; its materialized table is browser-session storage only.

Read `skills/decidekit/SKILL.md` before designing a production integration. For Rust or cross-language changes, run `python3 contracts/run_all.py` and keep the shared fixtures identical across implementations.
