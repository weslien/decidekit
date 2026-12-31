# DuckDB runtime third-party notices

The static website self-hosts every runtime asset it uses. It does not include MotherDuck cloud code, credentials, or a MotherDuck connection. DuckDB and DuckDB-WASM names are used nominatively to identify the upstream projects.

| Component | Version | License | Source |
|---|---|---|---|
| DuckDB-WASM browser package | 1.33.1-dev57.0 | MIT | `https://registry.npmjs.org/@duckdb/duckdb-wasm/-/duckdb-wasm-1.33.1-dev57.0.tgz` |
| DuckDB engine reported at runtime | v1.5.4 | MIT | `https://github.com/duckdb/duckdb/tree/v1.5.4` |
| Upstream reference requested for this integration | `d30fb3a` at review time | MIT | `https://github.com/motherduckdb/public-duckdb-wasm` |
| Apache Arrow | 17.0.0 | Apache-2.0 | `https://github.com/apache/arrow/tree/apache-arrow-17.0.0` |
| qs (transitive package dependency) | 6.14.1 | BSD-3-Clause | `https://github.com/ljharb/qs/tree/v6.14.1` |
| esbuild (build only, not shipped as a runtime dependency) | 0.28.2 | MIT | `https://github.com/evanw/esbuild/tree/v0.28.2` |

The runtime binaries are the pinned official npm and extension distributions, not binaries claimed to be built from the upstream reference commit. Exact package hashes are in `VERSION.json` and `SHA256SUMS`.

Full license texts are in `licenses/`:

- `DuckDB-MIT.txt` also covers the DuckDB-WASM distribution.
- `Apache-Arrow-Apache-2.0.txt`
- `qs-BSD-3-Clause.txt`
- `esbuild-MIT.txt` (build tooling notice)

Automatic extension installation and autoloading are disabled. This CSV-only website ships no extension binaries and loads none. DuckDB signature verification remains enabled; `allowUnsignedExtensions` is not set.
