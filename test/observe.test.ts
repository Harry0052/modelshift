import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { logLine, newRunId } from "../src/observe.js";

describe("observability", () => {
  it("emits one JSON log line per event with a run id and never splices fields into the message", () => {
    const id = newRunId();
    const line = JSON.parse(logLine(id, "compare.start", { manifest: 'x"\n{"event":"forged"}' }));
    expect(id).toMatch(/^run-[0-9a-f-]{36}$/);
    expect(line.event).toBe("compare.start");
    expect(line.runId).toBe(id);
    expect(line.manifest).toBe('x"\n{"event":"forged"}');
  });

  it("writes metrics.json and structured logs for a real-data bundle comparison", () => {
    const out = path.join(mkdtempSync(path.join(tmpdir(), "ms-")), "r");
    let stderr = "";
    try {
      execFileSync(
        process.execPath,
        [
          path.resolve("dist/cli.js"),
          "bundle",
          "--bundle",
          "data/bundle/helm-lite.json",
          "--baseline",
          "openai/gpt-4-0613",
          "--candidate",
          "openai/gpt-4-1106-preview",
          "--out",
          out,
          "--log-json",
        ],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
    } catch (error) {
      expect((error as { status: number }).status).toBe(1);
      stderr = (error as { stderr: string }).stderr;
    }
    const metrics = JSON.parse(readFileSync(path.join(out, "metrics.json"), "utf8"));
    expect(metrics).toMatchObject({
      decision: "block",
      exitCode: 1,
      cases: 140,
      criticalRegressions: 3,
    });
    const logs = stderr
      .split("\n")
      .filter((l) => l.startsWith("{"))
      .map((l) => JSON.parse(l));
    expect(logs.map((l) => l.event)).toEqual(["bundle.start", "bundle.finish"]);
    expect(new Set(logs.map((l) => l.runId))).toEqual(new Set([metrics.runId]));
  });
});
