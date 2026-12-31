---
name: decidekit
description: Build compact, safe, human-confirmed decision interviews against any SystemOne/Jev endpoint.
---

# Decidekit skill

## Use this skill when

- Every step has a small set of valid, current options.
- A decision model should rank options rather than invent workflow or SQL.
- A user must confirm completion before saves, materialization, or external effects; any auto-answer policy must be explicit and step-scoped.
- You need an audit trail of suggestions, selections, overrides, and backtracking.

## Do not use this skill when

- The task requires open-ended code or SQL generation with no valid-option constraint.
- The model needs credentials, arbitrary file/network access, or autonomous execution.
- Raw sensitive rows would be sent without explicit data-processing approval.
- A deterministic answer is required and model latency/variability is unacceptable.

## Integration workflow

### 1. Configure and verify the endpoint

Set the full decision URL, model ID, and optional token in the environment. Use custom headers or the injectable transport for gateways with different authentication. Capability discovery accepts `decisions`, `systemone`, and `jev`; direct `decide()` also works when no model catalog exists.

Never print tokens or request headers. Use TLS outside loopback tests.

### 2. Constrain the state

Build options from current schema and authorization policy. Give every option a stable unique ID and a short description. Support dynamic `Step.options(session)` callables for schema-aware choices. If no valid path exists, stop with an explanation rather than asking the model to invent one.

Keep state small: intent, answers, option metadata, and approved schema names/types. Do not include example rows or result samples by default.

### 3. Validate suggestions

The client validates choice IDs, noul range, score options, and response shape. The interview independently checks that the suggested ID exists in the current state. Treat every suggestion as untrusted input.

For `score`, local `options` map numeric levels to IDs and are removed from the wire. For `noul`, local `true_id` and `false_id` map the probability to domain options and are also removed from the wire.

### 4. Require explicit transitions

Display options, probabilities when supplied, and the model/source label. Let the user accept, override, or go back. Only `answer()` changes answers. Journal the suggestion, selected option, source, confirmation actor, and timestamp.

Human confirmation is the default. An application may opt into thresholded auto-answers for low-risk allowlisted steps, but it must validate the selected-option probability, reject rules/missing/invalid values, audit the policy decision, and stop before completion or side effects. A probability threshold is not evidence of calibration or correctness. See `examples/pipeline_interview.py --auto --threshold=0.8` for the reference example policy.

Rules are allowed only through `allow_rules=True` or an explicit selector and must be labeled as deterministic rules, not Clef. A configured endpoint failure must remain an error; never substitute rules silently.

### 5. Review change and completion

Recompute options when schema changes. Mark stale reviews and require fresh confirmation. `back()` clears dependent answers. `complete()` requires all steps and is idempotent; completion callbacks must also be idempotent because storage and side effects are not one distributed transaction.

Use a custom durable store for production sessions. `MemoryStore` is only a compact default.

### 6. Test and evaluate

Run:

```bash
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

The suite covers choice/noul/score, real loopback HTTP, custom headers, invalid options, dynamic options, confirmation, backtracking, idempotency, and no silent fallback. Then evaluate a representative real-endpoint set:

- Suggestion acceptance and override rate by step.
- Invalid-option rate (must be rejected).
- Backtrack rate and correction reasons.
- Confidence calibration and ambiguous-intent performance.
- Compile success and execution success by path.
- p50/p95/p99 latency, timeout rate, availability, and cost.
- User comprehension and possible anchoring from probabilities.

## Cross-language changes

Keep `contracts/` as the compatibility boundary. Run `python3 contracts/run_all.py` after changing the Python or Rust core. Do not weaken a fixture to make a binding pass; fix the implementation or version the contract explicitly. Node and WASM bindings must run the same fixtures before release.

## Distribution checklist

- **Python:** preserve dictionary APIs and release the GIL during HTTP. Test the installed wheel, not only `cargo test`.
- **Node:** use N-API camelCase names, populate criteria from current options, and await each suggestion before the matching transition. macOS needs dynamic lookup for N-API symbols.
- **WASM:** enable UUID `js` randomness and use `js_sys::Date::now()`. Keep network I/O outside the deterministic core and inject each async suggestion before transition.
- **UI:** preserve form values before rendering, label offline rules explicitly, require CORS for connected mode, and test mobile overflow and keyboard focus.
- **Static terminal:** run `PYTHONUNBUFFERED=1 python3 website/build.py --test` and `python3 website/build.py --pages`. TinyGPU/TinyCPU are hand-weighted demo scorers, not Clef; remote failures must remain visible, local mode must make no external requests, and materialized DuckDB tables are browser-session only.
- **All distributions:** run the same `contracts/` fixtures and never claim an unimplemented transport or UI is complete.

## Troubleshooting

| Symptom | Check |
|---|---|
| 400 on score | Remove local `options` from the wire; keep `criteria`. |
| 400 on noul | Remove local `true_id` / `false_id` from the wire. |
| 401/403 | Verify token environment, header name, tenant, and endpoint permission. |
| 404 | Verify the full SystemOne path, not a chat-completions path. |
| Capability unavailable | Check for `decisions`, `systemone`, or `jev`; direct `decide()` may still work. |
| Invalid suggestion | Rebuild options from current schema and reject the response. |
| Unexpected rules output | Confirm the source badge; configured failures must not fall back. |
| Duplicate completion | Make the callback idempotent and use a durable store with atomic status transitions. |
| WASM `time not implemented` | Use `js_sys::Date::now()` on WASM and `SystemTime` natively. |
| WASM linker rejects native rpath | Scope macOS flags with `CARGO_TARGET_AARCH64_APPLE_DARWIN_RUSTFLAGS`; never pass native rpath flags to `rust-lld` for WASM. |
| N-API method missing | Use camelCase (`setSuggestion`, `askWithOptions`). |
| Connected UI falls back to rules | Capture endpoint/token/checkbox values before the first render; do not wipe them during `start()`. |
| Score criteria rejected | Accept both map-form choice criteria and list-form score criteria. |

See `references/endpoint-contract.md` and `references/evaluation.md` for details.
