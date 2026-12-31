# Publishing checklist

The intended public repository is `https://github.com/weslien/decidekit`.

Before pushing, confirm:

- No credentials, tokens, customer data, or provider-private configuration are present.
- `PYTHONPATH=src python3 -m unittest discover -s tests -v` passes.
- `cargo test --manifest-path rust/Cargo.toml --workspace` and `python3 contracts/run_all.py` pass for polyglot changes.
- The wheel builds with correct name/version and includes `SKILL.md` and the example.
- `LICENSE`, `NOTICE`, `README.md`, and `AGENTS.md` are included.
- The repository visibility and name are explicitly approved.

With the GitHub CLI authenticated as `weslien`:

```bash
gh repo create weslien/decidekit --public --source . --push
```

Repository name and public visibility were explicitly approved by weslien.
