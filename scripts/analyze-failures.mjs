// Failure analysis over the committed bundle: why do candidate answers fail a contract the baseline met?
// Usage: node scripts/analyze-failures.mjs [baseline] [candidate]
import { readFileSync } from "node:fs";

const bundle = JSON.parse(
  readFileSync(new URL("../data/bundle/helm-lite.json", import.meta.url), "utf8"),
);
const [baseId = "openai/gpt-4-0613", candId = "openai/gpt-4-1106-preview"] = process.argv.slice(2);
const base = bundle.models.find((m) => m.id === baseId);
const cand = bundle.models.find((m) => m.id === candId);
const rows = { "no answer found (format)": 0, "wrong answer": 0 };
const byWorkflow = {};
for (const item of bundle.cases) {
  const gold = item.assertions[0].value;
  const [b] = base.outputs[item.caseId];
  const [c, text] = cand.outputs[item.caseId];
  if (b !== gold || c === gold) continue;
  const kind = c === "" ? "no answer found (format)" : "wrong answer";
  rows[kind] += 1;
  byWorkflow[item.workflowId] ??= { "no answer found (format)": 0, "wrong answer": 0 };
  byWorkflow[item.workflowId][kind] += 1;
  if (c === "" && process.env.SHOW) console.log(item.caseId, JSON.stringify(text.slice(0, 90)));
}
console.log(`${baseId} -> ${candId}: newly failing by cause`, rows);
console.log(byWorkflow);
