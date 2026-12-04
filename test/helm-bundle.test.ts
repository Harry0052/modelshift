import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareBundle, hashInput, type Bundle } from "../src/bundle.js";
import { renderHtml, renderSummary } from "../src/render.js";

// Real recorded outputs from HELM Lite v1.0.0, derived by scripts/fetch-data.mjs.
const bundle = JSON.parse(readFileSync("data/bundle/helm-lite.json", "utf8")) as Bundle & {
  validation: { instances: number; agree: number };
};
const critical = bundle.cases.filter((item) => item.severity === "critical").map((i) => i.caseId);

describe("HELM Lite recorded bundle", () => {
  it("is frozen and internally consistent", () => {
    expect(bundle.cases).toHaveLength(140);
    expect(bundle.models).toHaveLength(13);
    expect(critical).toHaveLength(15);
    for (const item of bundle.cases) expect(hashInput(item.input)).toBe(item.inputSha256);
    for (const model of bundle.models) expect(Object.keys(model.outputs)).toHaveLength(140);
  });

  it("extracts answers exactly as HELM's own metric scored them", () => {
    expect(bundle.validation.instances).toBe(26871);
    expect(bundle.validation.agree).toBe(26871);
  });

  it("blocks gpt-4-0613 -> gpt-4-1106-preview on three critical flips", () => {
    const report = compareBundle(bundle, {
      baseline: "openai/gpt-4-0613",
      candidate: "openai/gpt-4-1106-preview",
    });
    expect(report.decision).toBe("block");
    expect(report.exitCode).toBe(1);
    expect(report.criticalRegressions).toHaveLength(3);
    expect(report.counts.newlyFailing).toBe(20);
    expect(report.counts.fixed).toBe(3);
  });

  it("passes claude-2.0 -> claude-2.1 although eight noncritical cases newly fail", () => {
    const report = compareBundle(bundle, {
      baseline: "anthropic/claude-2.0",
      candidate: "anthropic/claude-2.1",
    });
    expect(report.decision).toBe("pass");
    expect(report.criticalRegressions).toEqual([]);
    expect(report.counts.newlyFailing).toBe(8);
    expect(report.counts.fixed).toBe(7);
  });

  it("blocks a candidate that is 19 cases better overall when one critical case flips", () => {
    const report = compareBundle(bundle, {
      baseline: "anthropic/claude-instant-v1",
      candidate: "openai/gpt-4-0613",
    });
    expect(report.counts.fixed - report.counts.newlyFailing).toBe(19);
    expect(report.decision).toBe("block");
    expect(report.criticalRegressions).toHaveLength(1);
  });

  it("labels unchanged failures as continuously failing, never as new regressions", () => {
    const report = compareBundle(bundle, {
      baseline: "anthropic/claude-instant-v1",
      candidate: "anthropic/claude-instant-1.2",
    });
    expect(report.decision).toBe("pass");
    expect(report.counts.newlyFailing).toBe(0);
    expect(report.counts.fixed).toBe(0);
    expect(report.counts.continuouslyFailing).toBe(40);
    expect(report.counts.passing).toBe(100);
  });

  it("is deterministic across repeat runs", () => {
    const options = { baseline: "openai/gpt-4-0613", candidate: "openai/gpt-4-1106-preview" };
    const first = JSON.stringify(compareBundle(bundle, options));
    for (let run = 0; run < 3; run += 1) {
      expect(JSON.stringify(compareBundle(bundle, options))).toBe(first);
    }
  });

  it("quarantines the suite when a case input no longer matches its pinned hash", () => {
    const report = compareBundle(bundle, {
      baseline: "openai/gpt-4-0613",
      candidate: "openai/gpt-4-1106-preview",
      transform: {
        inputBytes: (caseId, bytes) =>
          caseId === critical[0]
            ? new TextEncoder().encode(`${new TextDecoder().decode(bytes)} `)
            : bytes,
      },
    });
    expect(report.decision).toBe("quarantined");
    expect(report.exitCode).toBe(3);
    expect(report.reasons[0]).toContain("input hash mismatch");
  });

  it("reports a missing critical recording as insufficient evidence, not a regression", () => {
    const report = compareBundle(bundle, {
      baseline: "anthropic/claude-2.0",
      candidate: "anthropic/claude-2.1",
      transform: {
        recording: (side, caseId, rec) =>
          side === "candidate" && caseId === critical[0] ? null : rec,
      },
    });
    expect(report.decision).toBe("insufficient_evidence");
    expect(report.counts.inconclusive).toBe(1);
    expect(report.criticalRegressions).toEqual([]);
  });

  it("keeps a timeout separate from behavior regressions and shows the retry count", () => {
    const report = compareBundle(bundle, {
      baseline: "anthropic/claude-2.0",
      candidate: "anthropic/claude-2.1",
      retries: 2,
      transform: {
        recording: (side, caseId, rec) => {
          if (side !== "candidate" || caseId !== critical[0]) return rec;
          const attempts = [1, 2, 3].map((attempt) => ({ attempt, status: "timeout" as const }));
          return { ...rec, status: "timeout", attempts, output: undefined };
        },
      },
    });
    const timed = report.cases.find((item) => item.caseId === critical[0]);
    expect(timed?.outcome).toBe("inconclusive");
    expect(timed?.reason).toBe("candidate timeout after 3 attempts; retries configured 2");
    expect(report.decision).toBe("insufficient_evidence");
  });

  it("cannot emit live markup or a runnable command into the exported report", () => {
    const hostile = '<img src=x onerror="alert(1)"><script>fetch("//e")</script> $(rm -rf /)';
    const report = compareBundle(bundle, {
      baseline: "anthropic/claude-2.0",
      candidate: "anthropic/claude-2.1",
      transform: {
        recording: (side, caseId, rec) =>
          side === "candidate" && caseId === critical[0]
            ? { ...rec, output: { answer: "x", completion: hostile } }
            : rec,
      },
    });
    const html = renderHtml(renderSummary(report));
    expect(html).not.toMatch(/<img|<script/);
    expect(html).toContain("&lt;img src=x onerror=");
    expect(html).toContain("&lt;script&gt;fetch");
  });

  it("detects every seeded critical change and permits the unchanged candidate", () => {
    const model = "openai/gpt-4-0613";
    const clean = compareBundle(bundle, { baseline: model, candidate: model });
    expect(clean.decision).toBe("pass");
    expect(clean.counts.passing + clean.counts.continuouslyFailing).toBe(140);
    let seeded = 0;
    let detected = 0;
    for (const id of critical) {
      const report = compareBundle(bundle, {
        baseline: model,
        candidate: model,
        transform: {
          recording: (side, caseId, rec) =>
            side === "candidate" && caseId === id
              ? { ...rec, output: { answer: "seeded-change", completion: "seeded-change" } }
              : rec,
        },
      });
      const baselinePassed = clean.cases.find((item) => item.caseId === id)?.outcome === "passing";
      if (!baselinePassed) {
        // A case the baseline already fails cannot regress; it must not be reported as new.
        expect(report.decision).toBe("pass");
        continue;
      }
      seeded += 1;
      if (report.decision === "block" && report.criticalRegressions[0]?.caseId === id)
        detected += 1;
    }
    expect(seeded).toBe(14);
    expect(detected).toBe(14);
  });
});
