import { canonicalStringify, sha256 } from "./canonical.js";
import { GateError } from "./errors.js";
import { evaluateSuite, quarantinedReport, type GateReport } from "./evaluate.js";
import { buildCase, parseManifest } from "./suite-build.js";
import type { Assertion, LoadedSuite, Recording, Severity, SuiteManifest } from "./types.js";

/**
 * A recorded-output bundle: one frozen case list plus the recorded outputs of several model
 * revisions on exactly those cases. It is the in-memory twin of a suite directory, so the same
 * engine can run in a browser without a file system.
 */
export type BundleCase = {
  caseId: string;
  workflowId: string;
  severity: Severity;
  input: unknown;
  inputSha256: string;
  assertions: Assertion[];
};

export type BundleModel = {
  id: string;
  label: string;
  /** caseId -> [extracted answer, recorded completion text] */
  outputs: Record<string, [string, string]>;
};

export type Bundle = {
  schemaVersion: "1";
  bundleId: string;
  workflows: Record<string, { label: string; schema: Record<string, unknown> }>;
  cases: BundleCase[];
  models: BundleModel[];
};

export type Transform = {
  /** Replace the input bytes of a case (tamper test). */
  inputBytes?: (caseId: string, bytes: Uint8Array) => Uint8Array;
  /** Replace or drop (null) a recording envelope (tamper / missing-evidence test). */
  recording?: (side: "baseline" | "candidate", caseId: string, rec: Recording) => Recording | null;
};

export type BundleOptions = {
  baseline: string;
  candidate: string;
  retries?: number;
  /** Treat every case as critical instead of the frozen severities. */
  allCritical?: boolean;
  transform?: Transform;
};

export function inputBytesOf(input: unknown): Uint8Array {
  return new TextEncoder().encode(canonicalStringify(input));
}

export function hashInput(input: unknown): string {
  return sha256(inputBytesOf(input));
}

function recordingFor(
  model: BundleModel,
  item: BundleCase,
  version: string,
): Recording | undefined {
  const out = model.outputs[item.caseId];
  if (!out) return undefined;
  return {
    schemaVersion: "1",
    caseId: item.caseId,
    workflowId: item.workflowId,
    modelVersion: version,
    status: "completed",
    attempts: [{ attempt: 1, status: "completed" }],
    output: { answer: out[0], completion: out[1] },
  };
}

export function suiteFromBundle(bundle: Bundle, options: BundleOptions): LoadedSuite {
  const baseline = bundle.models.find((model) => model.id === options.baseline);
  const candidate = bundle.models.find((model) => model.id === options.candidate);
  if (!baseline || !candidate) {
    throw new GateError(2, "invalid_config", [
      `unknown model: ${!baseline ? options.baseline : options.candidate}`,
    ]);
  }
  const rootDir = `bundle:${bundle.bundleId}`;
  const cases = bundle.cases.map((item) => ({
    caseId: item.caseId,
    workflowId: item.workflowId,
    severity: options.allCritical ? ("critical" as const) : item.severity,
    input: `inputs/${item.caseId}.json`,
    outputSchema: `schemas/${item.workflowId}.json`,
    recording: `${item.caseId}.json`,
    inputSha256: item.inputSha256,
    assertions: item.assertions,
  }));
  const manifest: SuiteManifest = parseManifest({
    schemaVersion: "1",
    suiteId: bundle.bundleId,
    baselineVersion: baseline.id,
    candidateVersion: candidate.id,
    retries: options.retries ?? 1,
    redactions: [],
    baselineDir: "baseline",
    candidateDir: "candidate",
    cases,
  });
  const encoder = new TextEncoder();
  const loaded = manifest.cases.map((spec) => {
    const item = bundle.cases.find((entry) => entry.caseId === spec.caseId) as BundleCase;
    const workflow = bundle.workflows[item.workflowId];
    if (!workflow)
      throw new GateError(2, "invalid_config", [`unknown workflow ${item.workflowId}`]);
    const side = (kind: "baseline" | "candidate", model: BundleModel): Uint8Array | null => {
      const base = recordingFor(model, item, model.id);
      if (!base) return null;
      const rec = options.transform?.recording?.(kind, item.caseId, base) ?? null;
      const chosen = options.transform?.recording ? rec : base;
      return chosen ? encoder.encode(JSON.stringify(chosen)) : null;
    };
    const inputBytes = inputBytesOf(item.input);
    return buildCase(manifest, spec, {
      rootDir,
      inputBytes: options.transform?.inputBytes?.(item.caseId, inputBytes) ?? inputBytes,
      schemaBytes: encoder.encode(JSON.stringify(workflow.schema)),
      baselineBytes: side("baseline", baseline),
      candidateBytes: side("candidate", candidate),
      baselinePath: `${rootDir}/baseline/${spec.recording}`,
      candidatePath: `${rootDir}/candidate/${spec.recording}`,
    });
  });
  return { manifestPath: `${rootDir}/suite.manifest.json`, rootDir, manifest, cases: loaded };
}

/** Compare two recorded model revisions in a bundle. Quarantine is a decision, not a crash. */
export function compareBundle(bundle: Bundle, options: BundleOptions): GateReport {
  try {
    return evaluateSuite(suiteFromBundle(bundle, options));
  } catch (error) {
    if (error instanceof GateError && error.category === "quarantined") {
      return quarantinedReport(`${bundle.bundleId}`, error.details);
    }
    throw error;
  }
}
