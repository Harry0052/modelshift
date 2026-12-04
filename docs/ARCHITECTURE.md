# Architecture

```mermaid
flowchart LR
  subgraph data[Real data]
    H[HELM Lite raw results] -->|scripts/fetch-data.mjs, SHA-256 pinned| B[data/bundle/helm-lite.json]
    F[fixtures/valid test vectors] --> M[suite.manifest.json + recordings]
  end
  M -->|load.ts: read files| SB[suite-build.ts: bytes to LoadedCase]
  B -->|bundle.ts: in memory| SB
  SB -->|Ajv schema + hash + version checks| EV[evaluate.ts: classify pairs, gate decision]
  EV --> AS[assertions.ts: exact, enum, pattern, maxLength]
  EV --> R[render.ts: text, CI line, escaped HTML]
  R --> CLI[cli.ts: validate, compare, run, bundle]
  CLI --> O[observe.ts: run id, metrics.json, JSON logs]
  EV --> D[demo/: Vite site runs the same modules in the browser]
```

## Modules

| Module | Role | Touches the file system |
| --- | --- | --- |
| `suite-build.ts` | Turns raw bytes into a validated `LoadedCase`: manifest schema, input size and hash (quarantine on mismatch), output schema, recording envelope, version pin | no |
| `load.ts` | Resolves suite paths, refuses symlinks and path escapes, reads bytes, calls `suite-build.ts` | yes |
| `bundle.ts` | In-memory twin of a suite directory: assembles a suite from a recorded-output bundle for any baseline and candidate | no |
| `evaluate.ts` | Per-case state (pass, fail, timeout, error, missing, flaky), pair outcome, gate decision, exit code | no |
| `assertions.ts` | Deterministic contract checks. No fuzzy grading. | no |
| `render.ts` / `report.ts` | Text, CI summary, HTML with escaped model text / writing the report files | only `report.ts` |
| `observe.ts` | Run id, metrics, one JSON log line per event | no |
| `local-provider.ts` | Optional explicit local test provider reading a table file | yes |

Everything marked "no" runs unchanged in a browser. The demo aliases only `version.ts` (which reads `package.json`) to a build-time constant.

## Decisions

- `pass` (exit 0): no eligible critical case newly fails and every critical case has completed evidence.
- `block` (exit 1): at least one critical case passed on the baseline and fails on the candidate.
- `insufficient_evidence` (exit 3): a critical case is missing, timed out, errored or flaky. Never counted as a regression.
- `quarantined` (exit 3): an input hash or a model version pin does not match. Never counted as a regression.
- Exit 2: invalid configuration.

## Trust boundaries

Model text is data. It is JSON-escaped in `gate.json`, HTML-escaped in `gate.html`, truncated in summaries, and never interpreted. Suite paths cannot leave the suite directory, symlinks are refused, patterns must be short anchored literals, and JSON depth and string length are bounded.
