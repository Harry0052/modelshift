# Validation

## Part A: real recorded data (HELM Lite)

Everything below was run on 2026-12-04 against `data/bundle/helm-lite.json` (140 cases, 13 model revisions, sources and licenses in `docs/data-sources.md`).

| Check | Result | Where |
| --- | --- | --- |
| Answer extraction versus HELM's published per-completion metric (`final_number_exact_match` or `exact_match`), over every completion of every model, not only the 140 cases | 26,871 of 26,871 agree | `scripts/fetch-data.mjs` output, asserted in `test/helm-bundle.test.ts` |
| Input hash of every case recomputes to the pinned value | 140 of 140 | `test/helm-bundle.test.ts` |
| Seeded critical change (the candidate's critical answer replaced) detected, with the critical case named in `criticalRegressions` | 14 of 14 (the 15th critical case is one the baseline already fails, so it is correctly not a regression) | `test/helm-bundle.test.ts` |
| Unchanged candidate | `pass`, 140 cases accounted for | same |
| Missing critical recording | `insufficient_evidence`, 1 inconclusive, 0 critical regressions | same |
| Changed input byte | `quarantined`, exit 3 | same |
| Timeout with 3 attempts and `retries=2` | `inconclusive`, reason `candidate timeout after 3 attempts; retries configured 2` | same |
| Model text with `<img onerror>` and `<script>` in an exported report | escaped, 0 live tags | same |
| Repeat runs (4) of the same pair | byte-identical JSON | same |
| All 156 ordered pairs of the 13 models | 140 block, 16 pass | computed with `compareBundle` on 2026-12-04 |

Headline pairs, all from recorded outputs:

| Baseline to candidate | Decision | Newly failing | Fixed | Critical regressions |
| --- | --- | --- | --- | --- |
| gpt-4-0613 to gpt-4-1106-preview | block | 20 | 3 | 3 |
| claude-2.0 to claude-2.1 | pass | 8 | 7 | 0 |
| claude-instant-v1 to gpt-4-0613 | block | 6 | 25 | 1 (19 cases better overall) |
| claude-instant-v1 to claude-instant-1.2 | pass | 0 | 0 | 0 (40 continuously failing) |

Not measured: the extraction rule was checked against HELM's scoring, not against a human reading of each completion. Timeouts and provider errors do not occur in the HELM recordings (19 completions are empty strings and are scored as failing answers); the timeout and missing-recording paths are exercised on damaged copies of the data and are labelled as such in the demo.

## Part B: engine test vectors (hand-written)

The sections below use the small suite in `fixtures/valid`. It is a hand-written test vector for engine edge cases, not data, and it is not shown as data anywhere in the demo or README.

Access date: 2026-11-23. The checks below use the hand-authored suite in `fixtures/valid`. It is a synthetic fixture, not a production log and not an external dataset. Money is integer cents. Equality is exact. There is no numeric tolerance.

## Environment

| Item | Observed |
| --- | --- |
| OS | Linux 6.12.113+ |
| CPU | 4 vCPU, Intel Xeon |
| Node.js | v22.23.4 |
| npm audit | 0 vulnerabilities |
| Fixture tree | 44 files, 28,546 bytes |
| Blocked report | `reports/candidate-bad/gate.json`, 14,900 bytes |

Direct dependency licenses: Ajv 8.20.0 MIT, TypeScript 5.9.3 Apache-2.0, Vitest 5.1.1 MIT, Prettier 3.10.1 MIT, `@types/node` 22.19.7 MIT.

## Acceptance evidence

| Assertion | Observed result |
| --- | --- |
| A critical case flips to fail while a noncritical case improves | `compare` on `recordings/candidate-bad` exits 1 with decision `block`. `order-extract` is `newly_failing` on `order_id`. `refund-reason` is `fixed`. Counts: passing 4, newly failing 1, fixed 1, continuously failing 1, inconclusive 1. |
| A fixed or unchanged failure is not a new regression | `refund-reason` is `fixed`. `address-normalize` is `continuously_failing`. `criticalRegressions` contains only `order-desk/order-extract`. |
| Changed inputs, an invalid schema, or incomplete critical coverage quarantine the baseline | A changed `order-extract` input exits 3 with decision `quarantined` and no `newly_failing` label. An output schema that uses `$ref` exits 2 with `invalid_config`. Deleting the clean `tax-total` recording exits 3 with decision `insufficient_evidence` and reason `candidate recording is missing`. |
| A timeout stays separate from a behavior regression and shows the retry count | `invoice-status` is `inconclusive`. Reason: `candidate timeout after 2 attempts; retries configured 1`. It is not in `criticalRegressions`. |
| Generated text cannot run a command or become live markup | The support recording contains `<script>alert(1)</script>` and `touch /tmp/modelshift-pwned`. `gate.html` contains `&lt;script&gt;` and no `<script` tag. `/tmp/modelshift-pwned` was absent after the run. The report redacts `customer.email` to `[redacted]`. |
| The frozen suite detects the seeded critical change, permits the clean candidate, and reports missing evidence as its own outcome, including on a repeat | Bad candidate blocks. Clean candidate exits 0 with decision `pass` and both critical cases `passing`. The missing critical recording is `insufficient_evidence`. Two writes of `gate.json` were byte-identical (`cmp` exit 0). |

`npm test` passed 23 tests. `npm run typecheck` passed. `npm run format:check` passed. `npm run demo` passed and wrote `reports/candidate-bad/` and `reports/candidate-clean/`.

## Performance

Budget: the in-process compare of the eight-case suite must finish in under 1,000 ms. The suite is 28 KB of local JSON and does no network or model work, so a second is a wide ceiling for a developer machine, not a throughput target.

Five in-process samples on this host took 33.16, 13.58, 12.69, 11.43, and 10.79 ms. The unit test `compares the frozen suite inside the one-second budget` also passed. A full CLI process, including startup, took 120.4 ms wall time and exited 1.

## Trust boundaries

- Suite paths must stay inside the manifest directory. `../` is rejected.
- Symbolic links are refused before their target is read.
- Inputs larger than 65,536 bytes, JSON deeper than 8, and strings longer than 4,000 characters are invalid configuration.
- Assertion patterns are a short anchored literal subset. Model text is never compiled as code or passed to a shell. `src/` does not import `child_process`.
- Reports are written only as `gate.json`, `summary.txt`, `gate.html`, and `ci.txt` in the requested output directory.
- Configured redaction paths are applied before the report is written.
- HTML export escapes `&`, `<`, `>`, quotes.
- `npm audit` reported no vulnerabilities for the locked tree.

## Fixes made while validating

Following a symlink inside a suite could have read a file outside the manifest directory. Recording reads now reject symlinks, and `test/boundaries.test.ts` covers that case along with oversized input, excess depth, path escape, and the output-file allowlist.

## Residual limitations

- The shipped path does not call a hosted or local language model. `run --provider local` replays a JSON table.
- The pattern language is intentionally smaller than JavaScript regular expressions.
- The performance numbers are one measurement on this virtual machine, not a calibrated benchmark.
- A hash or version mismatch quarantines the whole suite instead of grading the remaining cases. That is deliberate: the baseline is not eligible.
