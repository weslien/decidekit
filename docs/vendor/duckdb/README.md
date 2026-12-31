# Self-hosted DuckDB-WASM runtime for the static terminal

- `duckdb-bundle.mjs`: browser API with Apache Arrow bundled; no import map or CDN.
- `duckdb-browser-{eh,mvp}.worker.js`: single-threaded workers; COOP/COEP headers are not required.
- `duckdb-{eh,mvp}.wasm.gz`: compressed engine modules. The website fetches and decompresses them with `DecompressionStream('gzip')`, then instantiates a Blob URL. Static hosts do not need special `Content-Encoding` headers for these files.
- `VERSION.json`, `SHA256SUMS`: pinned versions and hashes. `website/build.py` verifies every listed runtime file before copying it.

The EH path is browser-tested and the MVP assets are the compatibility fallback. Parquet/JSON extension files are not included or used by this CSV-only demo; extension entries in `VERSION.json` are upstream provenance metadata. Automatic extension installation and autoloading are disabled.

See `THIRD-PARTY-NOTICES.md` and `licenses/` for licensing. These assets make `website/build.py` independent of the separate evroc workspace prototype.
