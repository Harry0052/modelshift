import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { GateError } from "./errors.js";
import { resolveInside } from "./paths.js";
import { buildCase, errorMessage, parseManifest } from "./suite-build.js";
import type { LoadedCase, LoadedSuite, SuiteManifest } from "./types.js";

export type LoadOptions = {
  candidateDir?: string;
};

export function loadSuite(manifestPath: string, options: LoadOptions = {}): LoadedSuite {
  const absoluteManifest = path.resolve(manifestPath);
  const rootDir = path.dirname(absoluteManifest);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(absoluteManifest, "utf8"));
  } catch (error) {
    throw new GateError(2, "invalid_config", [
      `cannot read suite manifest ${manifestPath}: ${errorMessage(error)}`,
    ]);
  }
  const manifest = parseManifest(parsed);
  if (options.candidateDir) {
    manifest.candidateDir = options.candidateDir;
  }

  const seen = new Set<string>();
  const cases: LoadedCase[] = [];
  for (const spec of manifest.cases) {
    const key = `${spec.workflowId}/${spec.caseId}`;
    if (seen.has(key)) {
      throw new GateError(2, "invalid_config", [`duplicate case ${key}`]);
    }
    seen.add(key);
    cases.push(loadCase(rootDir, manifest, spec));
  }

  return { manifestPath: absoluteManifest, rootDir, manifest, cases };
}

function loadCase(
  rootDir: string,
  manifest: SuiteManifest,
  spec: SuiteManifest["cases"][number],
): LoadedCase {
  const label = `${spec.workflowId}/${spec.caseId}`;
  const inputPath = resolveSuitePath(rootDir, spec.input, label);
  const schemaPath = resolveSuitePath(rootDir, spec.outputSchema, label);
  const baselinePath = resolveSuitePath(
    rootDir,
    path.posix.join(manifest.baselineDir, spec.recording),
    label,
  );
  const candidatePath = resolveSuitePath(
    rootDir,
    path.posix.join(manifest.candidateDir, spec.recording),
    label,
  );
  return buildCase(manifest, spec, {
    rootDir,
    inputBytes: readBytes(inputPath, label, "input"),
    schemaBytes: readBytes(schemaPath, label, "output schema"),
    baselineBytes: readOptionalBytes(baselinePath),
    candidateBytes: readOptionalBytes(candidatePath),
    baselinePath,
    candidatePath,
  });
}

function resolveSuitePath(rootDir: string, request: string, label: string): string {
  try {
    return resolveInside(rootDir, request);
  } catch (error) {
    throw new GateError(2, "invalid_config", [`${label} ${errorMessage(error)}`]);
  }
}

function readBytes(filePath: string, label: string, kind: string): Buffer {
  const bytes = readOptionalBytes(filePath);
  if (bytes === null) {
    throw new GateError(2, "invalid_config", [`${label} cannot read ${kind}: file is missing`]);
  }
  return bytes;
}

function readOptionalBytes(filePath: string): Buffer | null {
  try {
    const stat = lstatSync(filePath);
    if (stat.isSymbolicLink()) {
      throw new GateError(2, "invalid_config", [`refusing to follow symlink ${filePath}`]);
    }
  } catch (error) {
    if (error instanceof GateError) throw error;
    if (isEnoent(error)) return null;
    throw new GateError(2, "invalid_config", [`cannot read ${filePath}: ${errorMessage(error)}`]);
  }
  return readFileSync(filePath);
}

function isEnoent(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
