# Changelog

## 0.2.0 - 2026-12-04

- Add a live demo that runs the gate engine in the browser on recorded outputs of 13 real model revisions from HELM Lite (140 cases), deployed to GitHub Pages from `main`.
- Add `modelshift bundle` to gate two models from a recorded-output bundle, and `data/bundle/helm-lite.json` derived by `scripts/fetch-data.mjs` from SHA-256-pinned HELM results.
- Split the engine into pure modules (`suite-build`, `bundle`, `render`) that run in a browser; replace `node:crypto` with `@noble/hashes`.
- Add run ids, `metrics.json` and `--log-json` structured logs.
- Add tests on real data: block, pass, unchanged failures, quarantine, missing evidence, timeouts with retry count, inert reports, seeded changes (14 of 14 detected).
- Add ESLint, coverage, Playwright end-to-end tests, CI, deploy and release workflows, Dependabot, issue and PR templates, `THIRD_PARTY_NOTICES.md`, `docs/` foundation, data sources, architecture, validation, model card and failure analysis.
- Fix the report `units` text, which wrongly mentioned money for suites without money fields.

## 0.1.0

- Add an offline CLI that compares recorded baseline and candidate outputs on exact workflow contracts.
- Block a release when an eligible critical case newly fails, including when a noncritical case improves.
- Label fixed, continuously failing, and inconclusive pairs, and keep timeouts and missing recordings out of the regression count.
- Quarantine a baseline whose input hash or model version does not match, and reject symlinks, oversized inputs, and paths that leave the suite.
- Ship the eight-case order-desk fixture, a hand-calculated oracle, and a demo that expects the seeded candidate to block and the corrected candidate to pass.
