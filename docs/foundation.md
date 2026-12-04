# Foundation research

Queried on 2026-12-04 with `gh api search/repositories`. Stars, license and last push are as returned that day.

| Project | Stars | License | Last push | Decision |
| --- | --- | --- | --- | --- |
| ajv-validator/ajv | 14,895 | MIT | 2026-09-06 | **Used.** Validates manifests, recordings and every per-workflow output schema. |
| vitest-dev/vitest | 17,634 | MIT | 2026-12-02 | **Used.** Test runner, plus `@vitest/coverage-v8` for the coverage number. |
| paulmillr/noble-hashes | 953 | MIT | 2026-11-17 | **Used.** Synchronous SHA-256 that is identical in Node and in the browser, so the same input-hash check runs in both. Replaces `node:crypto`. |
| vitejs/vite | 84,356 | MIT | 2026-12-03 | **Used** for the static demo site. |
| microsoft/playwright | 101,710 | Apache-2.0 | 2026-12-04 | **Used** for the end-to-end tests and the README screenshot. |
| stanford-crfm/helm | 2,985 | Apache-2.0 | 2026-09-01 | **Used as the data source.** Its public Lite results hold per-instance completions from many real model revisions on identical inputs. Its `final_number_exact_match` rule is reproduced and checked in `docs/validation.md`. |
| promptfoo/promptfoo | 27,984 | MIT | 2026-12-03 | Not used. A broad eval and red-team runner. ModelShift's scope is narrower: a pinned-baseline release gate with distinct outcomes for regressions, fixes, unchanged failures and missing evidence. `docs/overlap.md` compares the two. |
| EleutherAI/lm-evaluation-harness | 14,581 | MIT | 2026-11-04 | Not used. It runs models to produce scores. ModelShift consumes recorded outputs and needs no model or GPU. Its task definitions informed the multiple-choice contract only through HELM. |
| ollama/ollama | 189,018 | MIT | 2026-12-04 | Not used in the default path. A local provider adapter stays optional and explicit (`run --provider local`). |
| tj/commander.js | 28,480 | MIT | 2026-12-02 | Not used. The CLI has six flags and a hand-written parser covered by tests; a dependency would add more surface than it removes. |
| openai/evals | 19,829 | NOASSERTION | 2026-04-14 | Not used. No declared license in the search metadata, and the project is archival in pace. |

## Why recorded HELM outputs

The spec asks for the same inputs run through a baseline and a candidate. HELM Lite published exactly that: 13 model revisions answered the same instances. Pairs such as `openai/gpt-4-0613` and `openai/gpt-4-1106-preview`, or `anthropic/claude-2.0` and `anthropic/claude-2.1`, are real baseline and candidate revisions. Nothing in the demo was written by this project; the adapter only extracts the final answer from the recorded completion.
