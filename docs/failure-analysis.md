# Failure analysis

Golden cases: the 140 frozen cases with gold answers from the datasets. Command: `node scripts/analyze-failures.mjs openai/gpt-4-0613 openai/gpt-4-1106-preview`.

For `openai/gpt-4-0613` (baseline) to `openai/gpt-4-1106-preview` (candidate), 20 cases newly fail. Cause split, from the recorded outputs:

| Cause | GSM8K | MMLU | OpenBookQA | Total |
| --- | --- | --- | --- | --- |
| Wrong answer | 11 | 1 | 0 | 12 |
| No answer found (the completion has no final number, or is not a single letter) | 5 | 2 | 1 | 8 |

The format failures are visible in the recordings. For example the candidate answered `To` on `mmlu-abstract-algebra-id20` and `The` on `openbookqa-id5152`, a sentence start instead of a letter, where the baseline answered with the letter. A contract that requires exactly one letter treats that as a regression, which is the point of an exact contract: a downstream parser would break the same way. Whether the candidate is better at the underlying task is a separate question the gate does not claim to answer.

Three of the 20 are critical (two GSM8K, one MMLU), which is why the gate blocks. Re-run the script with other pairs to see their breakdown.
