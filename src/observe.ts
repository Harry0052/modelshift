import type { GateReport } from "./evaluate.js";

export type RunMetrics = {
  runId: string;
  command: string;
  decision: GateReport["decision"];
  exitCode: number;
  durationMs: number;
  cases: number;
  criticalRegressions: number;
  counts: GateReport["counts"];
};

export function newRunId(): string {
  return `run-${crypto.randomUUID()}`;
}

export function runMetrics(
  runId: string,
  command: string,
  report: GateReport,
  durationMs: number,
): RunMetrics {
  return {
    runId,
    command,
    decision: report.decision,
    exitCode: report.exitCode,
    durationMs: Math.round(durationMs * 100) / 100,
    cases: report.cases.length,
    criticalRegressions: report.criticalRegressions.length,
    counts: report.counts,
  };
}

/** One structured log line per event. Fields are data, never concatenated into the message. */
export function logLine(
  runId: string,
  event: string,
  fields: Record<string, unknown> = {},
): string {
  return JSON.stringify({ ts: new Date().toISOString(), level: "info", runId, event, ...fields });
}
