# ModelShift

[![Live demo](https://img.shields.io/badge/live%20demo-open-1f5fd1)](https://harry0052.github.io/modelshift/)
[![CI](https://github.com/Harry0052/modelshift/actions/workflows/ci.yml/badge.svg)](https://github.com/Harry0052/modelshift/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Release](https://img.shields.io/github/v/release/Harry0052/modelshift)](https://github.com/Harry0052/modelshift/releases)
[![Coverage](https://img.shields.io/endpoint?url=https://harry0052.github.io/modelshift/badges/coverage.json)](https://github.com/Harry0052/modelshift/actions/workflows/deploy-demo.yml)

**Live demo: https://harry0052.github.io/modelshift/**

ModelShift compares a candidate model with a pinned baseline and blocks the release when a critical workflow contract regresses. Recorded outputs are the default, so the gate needs no credentials, no network and no GPU.

[![ModelShift live demo: GPT-4 0613 to 1106-preview is blocked on three critical regressions](docs/assets/demo.png)](https://harry0052.github.io/modelshift/)

The demo runs the same TypeScript engine as the CLI in your browser, on recorded outputs of 13 real model revisions from [HELM Lite](https://crfm.stanford.edu/helm/lite/) (140 GSM8K, MMLU and OpenBookQA cases, identical inputs for every model). Pick any baseline and candidate and read the gate decision with per-case evidence.

## Features

- Exact, deterministic contracts (`exact`, `enum`, `pattern`, `maxLength`) plus Ajv schema validation of every output. No fuzzy grading.
- Pair outcomes: passing, newly failing, fixed, continuously failing, inconclusive, quarantined. Only a critical case that passed on the baseline and fails on the candidate blocks.
- Timeouts, provider errors and missing recordings are insufficient evidence with the configured retry count shown, never a behavior regression.
- A changed input hash or a wrong model version pin quarantines the suite.
- Reports are inert: model text is escaped in HTML, bounded in summaries and never executed.
- Structured JSON logs with a run id and a `metrics.json` per run.

## Quickstart

```bash
git clone https://github.com/Harry0052/modelshift && cd modelshift
make demo            # installs, builds the engine and the site, serves http://127.0.0.1:4173/
```

Prerequisites: Node.js 22 or newer, npm 10 or newer, make. Without make: `npm ci && npm --prefix demo ci && npm run demo:build && npm --prefix demo run preview`.

## Usage

Gate two recorded models from the real-data bundle (exit code 1 means blocked):

```bash
npm run build
node dist/cli.js bundle --bundle data/bundle/helm-lite.json \
  --baseline openai/gpt-4-0613 --candidate openai/gpt-4-1106-preview --out reports/helm
node dist/cli.js bundle --bundle data/bundle/helm-lite.json \
  --baseline anthropic/claude-2.0 --candidate anthropic/claude-2.1 --out reports/claude   # exit 0
```

Gate your own suite directory (manifest, inputs, schemas, recordings):

```bash
node dist/cli.js validate --manifest path/to/suite.manifest.json
node dist/cli.js compare  --manifest path/to/suite.manifest.json --out reports/mine [--format json] [--log-json]
node dist/cli.js run --provider local --manifest path/to/suite.manifest.json --provider-table local-provider.json --out reports/local
```

| Exit code | Meaning |
| --- | --- |
| 0 | Gate passed, or `validate` accepted the suite |
| 1 | Gate blocked on a new critical regression |
| 2 | Invalid configuration |
| 3 | Insufficient evidence or a quarantined baseline |

Reports written to `--out`: `gate.json`, `summary.txt`, `gate.html` (escaped), `ci.txt`, `metrics.json`.

### Observability

`--log-json` writes one structured line per event to stderr. Real output for the GPT-4 pair above (trimmed to the decision fields):

```text
{"ts":"2026-12-04T00:09:54.748Z","level":"info","runId":"run-d53c2a18-6742-4ef0-9d25-143e7cbc24cb","event":"bundle.start","bundle":"helm-lite-v1"}
{"ts":"2026-12-04T00:09:55.012Z","level":"info","runId":"run-d53c2a18-6742-4ef0-9d25-143e7cbc24cb","event":"bundle.finish","command":"bundle","decision":"block","exitCode":1,"durationMs":265.68,"cases":140,"criticalRegressions":3,"counts":{"passing":99,"newlyFailing":20,"fixed":3,"continuouslyFailing":18,"inconclusive":0,"quarantined":0}}
```

`metrics.json` carries the same run id and counters. The one-line CI summary in `ci.txt`: `modelshift decision=block exit=1 critical_regressions=3 cases=gsm8k-math/gsm-id7524:answer ...`.

## Architecture

```mermaid
flowchart LR
  H[HELM Lite raw results] -->|fetch-data.mjs, SHA-256 pinned| B[data/bundle/helm-lite.json]
  F[suite directory: manifest, inputs, recordings] -->|load.ts| SB[suite-build.ts]
  B -->|bundle.ts, in memory| SB
  SB --> EV[evaluate.ts: classify pairs, gate decision]
  EV --> R[render.ts / report.ts: text, CI line, escaped HTML]
  R --> CLI[cli.ts: validate, compare, run, bundle]
  CLI --> O[observe.ts: run id, metrics, JSON logs]
  EV --> D[demo/: the same modules in the browser]
```

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Data and validation

Real data only: [docs/data-sources.md](docs/data-sources.md) lists sources, licenses, checksums and how to reproduce. [docs/validation.md](docs/validation.md) records the measured results, for example answer extraction agreeing with HELM's own scoring on 26,871 of 26,871 recorded completions and 14 of 14 seeded critical changes detected. See also [docs/failure-analysis.md](docs/failure-analysis.md), [docs/model-card.md](docs/model-card.md) and [docs/foundation.md](docs/foundation.md).

## Tests

```bash
npm run lint
npm run test:coverage     # Vitest with v8 coverage
npm run fetch-data:check  # verifies the pinned checksums and that the bundle is reproducible
npm run e2e               # Playwright against the built demo (BASE_URL=... targets a live site)
```

## Tech stack

TypeScript, Node.js 22, Ajv 8, @noble/hashes, Vitest, ESLint, Prettier, Vite, Playwright. Dependencies and licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Roadmap

- More workflow adapters beyond single-answer text (structured JSON from real tool-free API logs).
- A `modelshift record` command that captures a candidate through an explicit local provider.
- Optional per-field tolerance for numeric contracts, off by default.
- Out of scope by design: chatbot ranking, agent replay, fuzzy grading, prompt optimization, automated rollout.

## Engine test vectors (hand-written suite)

This hand-written suite is a test vector for the engine, not data. One command runs the seeded candidate, the corrected candidate, and the invalid manifest:

```bash
npm run demo
```

The seeded candidate must block. Its report is written to `reports/candidate-bad/`:

| File | What it is |
| --- | --- |
| `gate.json` | Deterministic machine-readable decision |
| `summary.txt` | Human summary, newly failing cases first |
| `gate.html` | The same summary with model text escaped |
| `ci.txt` | One-line CI summary |

Expected decision: `block`, exit code 1, one critical regression. The broken field is `order_id` on `order-desk/order-extract`. The candidate value is `1042`. The contract is `^ORD-[0-9]{4}$`. The noncritical refund case is `fixed`, the address case is `continuously_failing`, and the invoice case is a timeout after 2 attempts with retries configured at 1.

Trace that finding:

1. Open `reports/candidate-bad/summary.txt` and read the `newly failing` section.
2. Note `evidence: recordings/baseline/order-extract.json | recordings/candidate-bad/order-extract.json`.
3. Open those files under `fixtures/valid/`. The baseline output is `ORD-1042`. The candidate output is `1042`.
4. The hand calculation is in `fixtures/oracle/calculations.md`: 2 widgets × 950 cents = 1900 cents, which both sides still match.

The corrected candidate writes `reports/candidate-clean/gate.json` with decision `pass` and exit code 0.

Machine output stays on stdout. The report path is on stderr. For JSON only:

```bash
node dist/cli.js compare --manifest fixtures/valid/suite.manifest.json --out reports/candidate-bad --format json
```

## Invalid input

A manifest that omits the baseline version, uses a severity the schema does not allow, and has no assertions is rejected before a gate decision. Exit code 2:

```bash
node dist/cli.js compare --manifest fixtures/invalid/suite.manifest.json --out reports/invalid
```

The stderr lines start with `invalid_config:` and name the broken fields. Fix the manifest and run `compare` again. Exit code 3 means the baseline is quarantined or critical evidence is missing; that is also not a behavior regression.

## Commands

```bash
node dist/cli.js --help
node dist/cli.js validate --manifest fixtures/valid/suite.manifest.json
node dist/cli.js compare --manifest fixtures/valid/suite.manifest.json --out reports/candidate-bad
node dist/cli.js compare --manifest fixtures/valid/suite.manifest.json --candidate-dir recordings/candidate-clean --out reports/candidate-clean
node dist/cli.js run --provider local --manifest fixtures/valid/suite.manifest.json --provider-table local-provider.json --out reports/local
```

| Exit code | Meaning |
| --- | --- |
| 0 | Gate passed, or `validate` accepted the suite |
| 1 | Gate blocked on a new critical regression |
| 2 | Invalid configuration |
| 3 | Insufficient evidence or a quarantined baseline |

## License

MIT, see [LICENSE](LICENSE). Data licenses are in [docs/data-sources.md](docs/data-sources.md). This is research software, not advice.

## Changes, contributing, security

[CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [Code of conduct](CODE_OF_CONDUCT.md). Report vulnerabilities through GitHub private vulnerability reporting.
