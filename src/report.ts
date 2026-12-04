import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { GateReport } from "./evaluate.js";
import { renderCiSummary, renderHtml, renderSummary } from "./render.js";
import { GateError } from "./errors.js";

export { escapeHtml, renderCiSummary, renderHtml, renderSummary } from "./render.js";

export function writeReport(
  report: GateReport,
  outDir: string,
): { jsonPath: string; textPath: string; htmlPath: string } {
  const resolved = path.resolve(outDir);
  mkdirSync(resolved, { recursive: true });
  const jsonPath = path.join(resolved, "gate.json");
  const textPath = path.join(resolved, "summary.txt");
  const htmlPath = path.join(resolved, "gate.html");
  const ciPath = path.join(resolved, "ci.txt");
  const summary = renderSummary(report);
  const ci = renderCiSummary(report);
  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(textPath, summary);
  writeFileSync(htmlPath, renderHtml(summary));
  writeFileSync(ciPath, ci);
  const stepSummary = process.env.GITHUB_STEP_SUMMARY;
  if (stepSummary) {
    try {
      appendFileSync(stepSummary, ci);
    } catch {
      // The report files are the supported export. A missing Actions summary file is not a gate failure.
    }
  }
  return { jsonPath, textPath, htmlPath };
}

export function assertOutputDir(outDir: string | undefined): string {
  if (!outDir || outDir.includes("\0")) {
    throw new GateError(2, "invalid_config", ["compare requires --out <directory>"]);
  }
  return outDir;
}
