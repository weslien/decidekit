# Decidekit Python binding

Rust 1.89+ and Python 3.9+ are required.

`RustInterview` exposes the deterministic Rust core to Python with dictionary inputs and outputs. `RustSystemOneClient` exposes async capabilities and decisions over real HTTP, releasing the GIL during network calls. The interview currently uses the core `MemoryStore`; custom store binding is a later milestone.

## Build and test

```bash
python3 -m pip install 'maturin>=1.7,<2'
python3 -m maturin build --manifest-path rust/bindings/python/Cargo.toml \
  --no-default-features --features extension-module --out dist
python3 -m pip install --no-deps dist/*.whl
python3 -m unittest discover -s rust/bindings/python/tests -v
```

On macOS, test builds that link the interpreter may need:

```bash
export PYO3_PYTHON="$(which python3)"
export CARGO_TARGET_AARCH64_APPLE_DARWIN_RUSTFLAGS="-C link-args=-Wl,-rpath,$(python3 -c 'import sysconfig; print(sysconfig.get_config_var("PYTHONFRAMEWORKPREFIX"))')"
cargo test --manifest-path rust/Cargo.toml --workspace
```

## Example

```python
from decidekit_rust import RustInterview

steps = [{
    "id": "goal",
    "title": "Goal",
    "question": {"type": "choice", "instructions": "Goal?", "criteria": {}},
    "options": [
        {"id": "spend", "label": "Spend", "description": "", "metadata": {}},
        {"id": "status", "label": "Status", "description": "", "metadata": {}},
    ],
}]

def provider(context, step, options):
    selected = options[-1]
    return {
        "source": "mock",
        "model": "mock",
        "option_id": selected["id"],
        "probabilities": {selected["id"]: 1.0},
        "confidence": None,
        "request_id": None,
        "reason": None,
    }

interview = RustInterview(steps, provider)
created = interview.create("demo", {"source": "example"})
session_id = created["session"]["id"]
print(created["question"]["suggestion"])
interview.answer(session_id, "status")
result = interview.complete(session_id, lambda session: {"answers": session["answers"]})
```

Provider callables receive `(context, step, options)` dictionaries and return a suggestion dictionary. Errors are `RuntimeError` values prefixed with the HTTP-like status. `ask_with_options`, `answer(..., options=...)`, and `back(..., options=...)` support dynamic options. Completion callbacks must be idempotent.

## HTTP client

```python
from decidekit_rust import RustSystemOneClient

client = RustSystemOneClient(
    "https://gateway.example/v1/systemone",
    "any-model",
    token="token-from-environment",
    headers={"X-Tenant": "example"},
)
print(client.capabilities())
response = client.decide(
    {"intent": "Show pending spend"},
    {"goal": {"type": "choice", "criteria": {"spend": "SUM(spent)", "status": "COUNT(*)"}}},
)
```

The extension tests cover the interview API, dynamic options, rules opt-in, capabilities, decisions, authentication headers, and a real loopback HTTP server.
