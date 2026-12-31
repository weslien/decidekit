# Shared contract fixtures

These fixtures are the compatibility boundary between the Python and Rust implementations. They contain no credentials, provider-private configuration, or customer data.

## Interview fixtures

Root `*.json` files describe (choice criteria may be a map; score criteria may be a list):

- `intent`, `metadata`, and `steps` with typed questions and valid options.
- A `rules`, `unavailable`, or `mock` provider. Mock providers map step IDs to suggestions and may return an error status.
- `actions`: `create`, `answer`, `ask_with_options`, `back`, and `complete`.
- `expected`: status, answers, event count, step index, result, review state, actors, seen option IDs, or an expected HTTP error status.

An action may include a `suggestion` and `step` to update the mock provider before that action. This models schema/option changes over time. `options` on an action supplies dynamic options for that step.

Session IDs and timestamps are deliberately excluded from comparisons. Event counts include question and back events; actor comparisons include question responses only.

## Decision-wire fixtures

`decisions/*.json` files contain a question, state, mock endpoint response, expected normalized answer, and `remove_fields`. They cover:

- Choice ID and probability validation.
- Noul true/false ID mapping and removal of local `true_id` / `false_id` from the wire.
- Score level-to-option mapping and removal of local `options` from the wire.
- Invalid choice rejection with HTTP 502.

## Run everything

```bash
python3 contracts/run_all.py
```

This runs the published Python reference tests, the Rust interview contract runner, and the Rust decision runner against a real loopback HTTP server (capabilities, authentication headers, wire shape, and normalization). To run them separately:

```bash
PYTHONPATH=src python3 -m unittest tests.test_contracts -v
cargo run --manifest-path rust/Cargo.toml -p decidekit-core --bin contract_runner -- contracts
cargo run --manifest-path rust/Cargo.toml -p decidekit-client --bin decision_runner -- contracts/decisions
```

`schema/fixture.schema.json` documents the core fixture envelope. When adding a fixture, run both implementations and compare the complete expected state, not only the final answer.
