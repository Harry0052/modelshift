# Model card: the answer-extraction adapter and the gate

ModelShift contains no trained model. The only learned-model artifacts are the recorded outputs of third-party models, so this card covers the evaluation setup built around them.

| Item | Value |
| --- | --- |
| Task | Deterministic contract checks on recorded outputs: GSM8K final number, MMLU and OpenBookQA letter |
| Data | 140 frozen cases (60 math, 40 knowledge, 40 commonsense), 13 recorded model revisions, `docs/data-sources.md` |
| Split and leakage | There is no training. Case selection is a hash order of the instance id and never looks at any model answer. Critical cases are fixed before comparison. |
| Extraction | HELM's final-number rule; a single letter A to D. Agrees with HELM's own metric on 26,871 of 26,871 recorded completions. |
| Evaluation | Exact match of the extracted answer against the gold value. Counts are exact; no thresholds and no score smoothing. |
| Calibration and ROC/PR | Not applicable. The gate's output is categorical (pass, block, insufficient evidence, quarantined), not a probability. The measured quantity that matters is whether every seeded critical change is detected and no false block is raised: 14 of 14 seeded changes detected, unchanged candidate passes (`test/helm-bundle.test.ts`). |
| Known limits | 15 critical cases is a small canary set. Exact match counts a correct answer with extra text as failing only if the extraction rule cannot find it. Prose quality, tool use and agent behaviour are out of scope. |
| Intended use | A release gate on workflows a maintainer already defined as contracts. Not a leaderboard and not advice. |

## Drift and MLOps note

A provider revision changes behaviour under an unchanged model name. ModelShift pins the baseline version string in the manifest and refuses a recording whose `modelVersion` differs (quarantine). It pins each input by SHA-256, so a silently edited case cannot make two runs comparable. For production use: record both versions on the same frozen cases on every candidate, store `gate.json` and `metrics.json` with the release, and re-baseline only through a reviewed manifest change. Track the critical-regression count and the fixed-to-newly-failing ratio per release; a rising count of `continuously_failing` cases is a drift signal on its own.
