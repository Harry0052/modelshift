# ModelShift

Offline release gate: compares a candidate model with a pinned baseline on exact workflow contracts. TypeScript, Node 22.

## Commands

- Install: `npm ci && npm --prefix demo ci` (or `make install`)
- Lint: `npm run lint` (ESLint + Prettier check). Format: `npm run format`
- Typecheck: `npm run typecheck`
- Test + coverage: `npm run test:coverage` (builds first; summary in `coverage/coverage-summary.json`)
- Build engine: `npm run build` (output `dist/`)
- CLI demo on the hand-written vectors: `npm run demo:cli`
- Fetch/verify real data and rebuild the bundle: `npm run fetch-data` (`:check` also diffs the committed bundle)
- Demo site: `npm run demo:build` (output `demo/dist`), serve with `make demo` (port `DEMO_PORT`, default 4173)
- E2E: `npm run e2e` (serves the build; `BASE_URL=<url>` targets a live site)
- Screenshot for the README: `npm run screenshot` (writes `docs/assets/demo.png`)
- Notices: `npm run notices`

## Layout

- `src/` engine. `suite-build.ts`, `bundle.ts`, `evaluate.ts`, `assertions.ts`, `render.ts`, `observe.ts` must stay free of `node:*` imports because the demo bundles them. File access lives only in `load.ts`, `report.ts`, `cli.ts`, `local-provider.ts`, `paths.ts`, `version.ts`.
- `data/bundle/helm-lite.json` is generated; never edit by hand. `data/sources.lock.json` pins SHA-256 of the upstream files. `data/raw/` is a git-ignored cache.
- `fixtures/valid` is a hand-written test vector, not data. Do not present it as data.
- `demo/` is the Vite site; `demo/public/data` is a build-time copy of the bundle.
- `docs/` foundation, data-sources, validation, architecture, model-card, failure-analysis; `docs/history/` build logs.

## Conventions

- Data rules: no fake data in product, demo or README. Real recordings only; every number in docs comes from a command output. Tamper tests in the demo are labelled as damaged copies.
- A timeout, error or missing recording is insufficient evidence, never a behavior regression. Keep that separation.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `ci:`, `build:`). Small commits.
- Pin GitHub Actions to full SHAs with a version comment. No secrets; `.env.example` holds placeholders only.
