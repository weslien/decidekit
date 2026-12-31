# Decidekit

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


## Rust core and shared contracts

The repository now includes a compiling Rust 1.89+ workspace under `rust/` and language-neutral fixtures under `contracts/`. The deterministic interview core and PyO3 dictionary binding are implemented; HTTP transport, Node, WASM, and UI distributions are planned, not claimed complete.

```bash
cargo test --manifest-path rust/Cargo.toml --workspace
cargo run --manifest-path rust/Cargo.toml -p decidekit-core --bin contract_runner -- contracts
python3 contracts/run_all.py
```

The Python reference and Rust runner execute the same six interview fixtures; four additional fixtures cover choice/noul/score wire normalization and invalid responses. See `contracts/README.md`, `rust/README.md`, and `rust/bindings/python/README.md` for status and build instructions. The published Python API remains unchanged.

## Agent skills

Read **[AGENTS.md](AGENTS.md)** and **[skills/decidekit/SKILL.md](skills/decidekit/SKILL.md)** for design, security, troubleshooting, and evaluation checklists. The short version: constrain options, minimize state, validate suggestions, require confirmation, journal overrides, and measure real usage.

## License and scope

Apache-2.0; see `LICENSE` and `NOTICE`. No model weights, provider credentials, or provider-specific deployment configuration are included. This is an independent implementation of the decision-request pattern, not a model or an endorsement.

Repository: `https://github.com/weslien/decidekit`
