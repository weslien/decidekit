# Decidekit Node binding

Node 18+ is supported. The package contains a native N-API module, an async JavaScript wrapper, and TypeScript declarations.

## Build and test

```bash
python3 rust/bindings/node/build.py --test
# or, after building
node --test rust/bindings/node/tests/*.test.mjs
```

`build.py` compiles `decidekit-node`, copies the platform library to `decidekit_node.node`, and optionally runs the tests. On macOS it adds `-undefined dynamic_lookup` so Node resolves N-API symbols at load time and aligns the deployment target with the host.

## API

```js
const { Interview, SystemOneClient } = require('./index.js');

const client = new SystemOneClient({
  endpoint: 'https://gateway.example/v1/systemone',
  model: 'any-model',
  token: process.env.SYSTEMONE_TOKEN,
  headers: { 'X-Tenant': 'example' },
});

const interview = new Interview(steps, { client });
const created = await interview.create('Show pending spend');
const sessionId = created.session.id;
await interview.answer(sessionId, 'spend');
const result = await interview.complete(sessionId, { executed: false });
```

The wrapper awaits each async suggestion and calls `setSuggestion` before the corresponding Rust-core transition. It also populates choice criteria and score options from current valid options. Native methods use camelCase: `setSuggestion` and `askWithOptions`.

The tests cover capabilities, decisions, bearer/custom headers, confirmation, backtracking, dynamic options, idempotent completion, and explicit rules mode.
