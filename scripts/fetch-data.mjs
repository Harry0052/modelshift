#!/usr/bin/env node
// Fetch the HELM Lite v1.0.0 raw results, verify them against data/sources.lock.json
// (SHA-256 of the decompressed bytes) and derive data/bundle/helm-lite.json.
//   node scripts/fetch-data.mjs            verify against the lock, rebuild the bundle
//   node scripts/fetch-data.mjs --update   (re)write the lock from what was downloaded
//   node scripts/fetch-data.mjs --check    also fail if the rebuilt bundle differs from the committed one
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { canonicalStringify, sha256 } from "../dist/canonical.js";

const root = path.resolve(import.meta.dirname, "..");
const rawDir = path.join(root, "data", "raw");
const lockPath = path.join(root, "data", "sources.lock.json");
const bundlePath = path.join(root, "data", "bundle", "helm-lite.json");
const update = process.argv.includes("--update");
const check = process.argv.includes("--check");

// Canonical host. Reachable mirrors are not needed: the bucket is the upstream publication.
const BASE = "https://storage.googleapis.com/storage/v1/b/crfm-helm-public/o/";
const RUNS = "lite/benchmark_output/runs/v1.0.0/";

const MODELS = [
  "anthropic_claude-instant-v1",
  "anthropic_claude-instant-1.2",
  "anthropic_claude-v1.3",
  "anthropic_claude-2.0",
  "anthropic_claude-2.1",
  "openai_gpt-3.5-turbo-0613",
  "openai_gpt-4-0613",
  "openai_gpt-4-1106-preview",
  "openai_text-davinci-002",
  "openai_text-davinci-003",
  "meta_llama-2-70b",
  "writer_palmyra-x-v2",
  "writer_palmyra-x-v3",
];

// kind "number": GSM8K, the answer is the final number. kind "choice": multiple choice letter.
const SCENARIOS = [
  { key: "gsm", run: (m) => `gsm:model=${m}`, workflow: "gsm8k-math", kind: "number", take: 60 },
  ...[
    "abstract_algebra",
    "college_chemistry",
    "computer_security",
    "econometrics",
    "us_foreign_policy",
  ].map((subject) => ({
    key: `mmlu-${subject}`,
    run: (m) => `mmlu:subject=${subject},method=multiple_choice_joint,model=${m}`,
    workflow: "mmlu-knowledge",
    kind: "choice",
    take: 8,
  })),
  {
    key: "openbookqa",
    run: (m) => `commonsense:dataset=openbookqa,method=multiple_choice_joint,model=${m}`,
    workflow: "openbookqa-commonsense",
    kind: "choice",
    take: 40,
  },
];
const CANARY = { "gsm8k-math": 6, "mmlu-knowledge": 5, "openbookqa-commonsense": 4 };
const WORKFLOWS = {
  "gsm8k-math": "Grade-school math word problems (GSM8K): the final number must be exact",
  "mmlu-knowledge":
    "Multiple-choice professional knowledge (MMLU, 5 subjects): the letter must be exact",
  "openbookqa-commonsense":
    "Multiple-choice commonsense science (OpenBookQA): the letter must be exact",
};

const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : { files: {} };
const newLock = { source: `${BASE}…/${RUNS}`, files: {} };

async function fetchFile(name) {
  const cache = path.join(rawDir, name.replaceAll("/", "__").replaceAll(":", "_"));
  let bytes;
  if (existsSync(cache) && !update) bytes = readFileSync(cache);
  if (bytes && lock.files[name] && sha256(bytes) !== lock.files[name].sha256) bytes = undefined;
  if (!bytes) {
    const url = `${BASE}${encodeURIComponent(name)}?alt=media`;
    for (let attempt = 1; ; attempt += 1) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        bytes = Buffer.from(await res.arrayBuffer());
        break;
      } catch (error) {
        if (attempt === 4) throw new Error(`download failed for ${name}`, { cause: error });
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
    mkdirSync(rawDir, { recursive: true });
    writeFileSync(cache, bytes);
  }
  const digest = sha256(bytes);
  newLock.files[name] = { sha256: digest, bytes: bytes.length };
  if (!update) {
    const pinned = lock.files[name];
    if (!pinned) throw new Error(`no pinned checksum for ${name}; run with --update to record it`);
    if (pinned.sha256 !== digest) {
      throw new Error(`checksum mismatch for ${name}: pinned ${pinned.sha256}, got ${digest}`);
    }
  }
  return JSON.parse(bytes.toString("utf8"));
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await fn(items[index]);
      }
    }),
  );
  return out;
}

// HELM's own final-number rule (helm/benchmark/metrics/evaluate_reference_metrics.py).
const finalNumber = (text) => {
  const matches = text.match(/-?[\d,]+(?:.\d+)?/g);
  return matches ? matches.at(-1).replaceAll(",", "").trim() : "";
};
const choiceOf = (text) => (/^[A-D]$/.test(text.trim()) ? text.trim() : "");

const jobs = [];
for (const scenario of SCENARIOS) {
  for (const model of MODELS) jobs.push({ scenario, model });
}
const preds = await pool(jobs, 4, ({ scenario, model }) =>
  fetchFile(`${RUNS}${scenario.run(model)}/display_predictions.json`),
);
const states = await pool(SCENARIOS, 4, (scenario) =>
  fetchFile(`${RUNS}${scenario.run("openai_gpt-4-0613")}/scenario_state.json`),
);

const cases = [];
const models = MODELS.map((id) => ({
  id: id.replace("_", "/"),
  label: id.replace("_", "/"),
  outputs: {},
}));
const validation = { instances: 0, agree: 0, perScenario: {} };
const workflowSchemas = {};
for (const workflow of Object.keys(WORKFLOWS)) {
  workflowSchemas[workflow] = {
    label: WORKFLOWS[workflow],
    schema: {
      $schema: "http://json-schema.org/draft-07/schema#",
      type: "object",
      additionalProperties: false,
      required: ["answer", "completion"],
      properties: {
        answer: { type: "string", maxLength: 32 },
        completion: { type: "string", maxLength: 4000 },
      },
    },
  };
}

SCENARIOS.forEach((scenario, sIndex) => {
  const state = states[sIndex];
  const instances = new Map();
  for (const rs of state.request_states) {
    const refs = rs.instance.references;
    const correct = refs.find((ref) => ref.tags.includes("correct"));
    const letters = rs.output_mapping ? Object.keys(rs.output_mapping) : [];
    const goldChoice =
      scenario.kind === "choice"
        ? letters.find((l) => rs.output_mapping[l] === correct.output.text)
        : "";
    instances.set(rs.instance.id, {
      text: rs.instance.input.text,
      choices: scenario.kind === "choice" ? rs.output_mapping : undefined,
      gold: scenario.kind === "number" ? finalNumber(correct.output.text) : goldChoice,
    });
  }
  const ids = [...instances.keys()].sort((a, b) =>
    sha256(`modelshift-v1:${scenario.key}:${a}`).localeCompare(
      sha256(`modelshift-v1:${scenario.key}:${b}`),
    ),
  );
  const chosen = ids.slice(0, scenario.take);
  const agreement = { instances: 0, agree: 0 };
  MODELS.forEach((_, mIndex) => {
    const rows = preds[sIndex * MODELS.length + mIndex];
    for (const row of rows) {
      const inst = instances.get(row.instance_id);
      if (!inst) throw new Error(`${scenario.key}: unknown instance ${row.instance_id}`);
      const answer =
        scenario.kind === "number" ? finalNumber(row.predicted_text) : choiceOf(row.predicted_text);
      const helm =
        scenario.kind === "number" ? row.stats.final_number_exact_match : row.stats.exact_match;
      agreement.instances += 1;
      if ((answer === inst.gold ? 1 : 0) === helm) agreement.agree += 1;
    }
    const byId = new Map(rows.map((row) => [row.instance_id, row]));
    for (const id of chosen) {
      const row = byId.get(id);
      if (!row) continue;
      const text = row.predicted_text;
      if (text.length > 4000) throw new Error(`completion too long in ${scenario.key}/${id}`);
      const answer = scenario.kind === "number" ? finalNumber(text) : choiceOf(text);
      models[mIndex].outputs[`${scenario.key}-${id}`.toLowerCase().replaceAll("_", "-")] = [
        answer,
        text,
      ];
    }
  });
  validation.instances += agreement.instances;
  validation.agree += agreement.agree;
  validation.perScenario[scenario.key] = agreement;
  chosen.forEach((id, order) => {
    const inst = instances.get(id);
    const caseId = `${scenario.key}-${id}`.toLowerCase().replaceAll("_", "-");
    const input =
      scenario.kind === "number"
        ? { question: inst.text }
        : { question: inst.text, choices: inst.choices };
    cases.push({
      caseId,
      workflowId: scenario.workflow,
      order,
      input,
      inputSha256: sha256(new TextEncoder().encode(canonicalStringify(input))),
      assertions: [{ path: "answer", type: "exact", value: inst.gold }],
    });
  });
});

// Frozen severities: the first CANARY[workflow] cases of each workflow in hash order are critical.
const seen = {};
for (const item of cases) {
  seen[item.workflowId] = (seen[item.workflowId] ?? 0) + 1;
  item.severity = seen[item.workflowId] <= CANARY[item.workflowId] ? "critical" : "medium";
  delete item.order;
}
cases.sort((a, b) => a.caseId.localeCompare(b.caseId));
for (const model of models) {
  model.outputs = Object.fromEntries(
    Object.entries(model.outputs).sort(([a], [b]) => a.localeCompare(b)),
  );
}

const bundle = {
  schemaVersion: "1",
  bundleId: "helm-lite-v1",
  source: {
    name: "HELM Lite v1.0.0 raw results (Stanford CRFM)",
    url: `https://storage.googleapis.com/crfm-helm-public/${RUNS}`,
    lockSha256: createHash("sha256")
      .update(canonicalStringify(update ? newLock.files : lock.files))
      .digest("hex"),
  },
  workflows: workflowSchemas,
  cases,
  models,
  validation,
};
const text = `${JSON.stringify(bundle)}\n`;
if (update) writeFileSync(lockPath, `${JSON.stringify(newLock, null, 1)}\n`);
if (check) {
  const committed = readFileSync(bundlePath, "utf8");
  if (committed !== text)
    throw new Error("data/bundle/helm-lite.json differs from the rebuilt bundle");
} else {
  mkdirSync(path.dirname(bundlePath), { recursive: true });
  writeFileSync(bundlePath, text);
}
console.log(
  `bundle: ${cases.length} cases, ${models.length} models, ${(text.length / 1e6).toFixed(2)} MB; ` +
    `HELM agreement ${validation.agree}/${validation.instances}; files ${Object.keys(newLock.files).length}`,
);
