# Data sources

All demo data is real. Nothing is simulated.

## HELM Lite v1.0.0 raw results

| Item | Value |
| --- | --- |
| Publisher | Stanford Center for Research on Foundation Models (CRFM), project HELM |
| Location | `https://storage.googleapis.com/crfm-helm-public/lite/benchmark_output/runs/v1.0.0/` (public Google Cloud Storage bucket) |
| What is read | `display_predictions.json` for 13 models x 7 scenarios (91 files), and one `scenario_state.json` per scenario (7 files) for the inputs, choices and gold references |
| Size | 98 files, 37,058,330 bytes decompressed |
| Integrity | `data/sources.lock.json` pins the SHA-256 and size of every file. `scripts/fetch-data.mjs` refuses a file whose hash differs. |
| License | The HELM code is Apache-2.0. The publisher states no separate license for the result files. They contain model-provider outputs; the provider terms were not verified. They are used here read-only for research, and only 140 cases per model are redistributed in the derived bundle. |
| Attribution | Liang et al., "Holistic Evaluation of Language Models", Transactions on Machine Learning Research (2023). |

The bucket is the canonical host and is reachable, so no mirror is used.

## Underlying benchmark datasets

| Dataset | License | Verified from |
| --- | --- | --- |
| GSM8K (OpenAI) | MIT | `LICENSE` in github.com/openai/grade-school-math |
| MMLU (Hendrycks et al.), subjects abstract_algebra, college_chemistry, computer_security, econometrics, us_foreign_policy | MIT | `LICENSE` in github.com/hendrycks/test |
| OpenBookQA (Allen Institute for AI) | Apache-2.0 | `LICENSE` in github.com/allenai/OpenBookQA |

LegalBench and MedQA are present in the HELM bucket but are not used, because their per-task licenses were not reviewed.

## Models (recorded outputs only, no model is run)

anthropic claude-instant-v1, claude-instant-1.2, claude-v1.3, claude-2.0, claude-2.1; openai gpt-3.5-turbo-0613, gpt-4-0613, gpt-4-1106-preview, text-davinci-002, text-davinci-003; meta llama-2-70b; writer palmyra-x-v2, palmyra-x-v3.

## Reproduce

```bash
npm ci
npm run fetch-data          # downloads to data/raw (git-ignored), verifies SHA-256, rewrites data/bundle/helm-lite.json
npm run fetch-data:check    # same, and fails if the rebuilt bundle differs from the committed one
```

`node scripts/fetch-data.mjs --update` rewrites the lock file; use it only to adopt a new upstream release on purpose.

## Derivation

1. Per scenario, instances are ordered by `sha256("modelshift-v1:<scenario>:<instance id>")` and the first N are kept: 60 GSM8K, 8 per MMLU subject (40), 40 OpenBookQA. 140 cases, identical for all 13 models. The ordering does not depend on any model's answers.
2. The recorded completion is kept verbatim. The contract field `answer` is extracted from it: the final number (HELM's regular expression, commas removed) for GSM8K, or a single letter A to D for multiple choice. Anything else yields an empty answer, which fails the contract.
3. The gold value comes from the dataset reference in `scenario_state.json`.
4. Critical cases are the first 6 GSM8K, 5 MMLU and 4 OpenBookQA cases in that hash order (15 total). All others are `medium`. This is a fixed policy chosen before any comparison; the demo also offers a strict mode where every case is critical.
5. `data/bundle/helm-lite.json` (about 0.36 MB) holds cases, inputs, input hashes, assertions and the 13 x 140 recorded outputs.
