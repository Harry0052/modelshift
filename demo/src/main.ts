import "./style.css";
import { compareBundle, type Bundle, type BundleOptions } from "../../src/bundle";
import type { CaseEvidence, GateReport } from "../../src/evaluate";
import { renderCiSummary, renderHtml, renderSummary } from "../../src/render";
import { fetchJson, fmtInt, h, mountShell } from "./ui";

type DemoBundle = Bundle & {
  source: { name: string; url: string; lockSha256: string };
  validation: { instances: number; agree: number };
};

const app = mountShell({
  title: "ModelShift",
  pitch:
    "Compare a candidate model with a pinned baseline and block the release when a critical workflow contract regresses. The gate engine below is the same TypeScript code as the CLI, running in your browser on recorded outputs of real models.",
  repo: "Harry0052/modelshift",
  datasets: [
    {
      name: "HELM Lite v1.0.0 raw results (Stanford CRFM)",
      license: "HELM code Apache-2.0; no licence stated for the result files",
      url: "https://crfm.stanford.edu/helm/lite/",
    },
    { name: "GSM8K", license: "MIT", url: "https://github.com/openai/grade-school-math" },
    { name: "MMLU", license: "MIT", url: "https://github.com/hendrycks/test" },
    { name: "OpenBookQA", license: "Apache-2.0", url: "https://github.com/allenai/OpenBookQA" },
  ],
  notice:
    "Research software, not advice. Every model output on this page is a recorded output from HELM Lite; nothing calls a live model.",
});

const PRESETS: Array<{ label: string; baseline: string; candidate: string }> = [
  {
    label: "GPT-4 0613 to 1106-preview",
    baseline: "openai/gpt-4-0613",
    candidate: "openai/gpt-4-1106-preview",
  },
  {
    label: "Claude 2.0 to 2.1",
    baseline: "anthropic/claude-2.0",
    candidate: "anthropic/claude-2.1",
  },
  {
    label: "Claude Instant to GPT-4 0613",
    baseline: "anthropic/claude-instant-v1",
    candidate: "openai/gpt-4-0613",
  },
  {
    label: "Claude Instant v1 to 1.2",
    baseline: "anthropic/claude-instant-v1",
    candidate: "anthropic/claude-instant-1.2",
  },
];

const OUTCOMES: Array<[CaseEvidence["outcome"], string, string]> = [
  ["newly_failing", "Newly failing", "bad"],
  ["quarantined", "Quarantined", "warn"],
  ["inconclusive", "Inconclusive", "warn"],
  ["continuously_failing", "Continuously failing", "warn"],
  ["fixed", "Fixed", "good"],
  ["passing", "Passing", "good"],
];

const DECISIONS: Record<GateReport["decision"], { label: string; pill: string; icon: string }> = {
  pass: { label: "PASS", pill: "good", icon: "✓" },
  block: { label: "BLOCK", pill: "bad", icon: "✕" },
  insufficient_evidence: { label: "INSUFFICIENT EVIDENCE", pill: "warn", icon: "!" },
  quarantined: { label: "QUARANTINED", pill: "warn", icon: "!" },
};

function download(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function answerOf(side: CaseEvidence["baseline"]): string {
  const output = side.output as { answer?: string } | null;
  if (side.status !== "completed") return `(${side.status})`;
  return output?.answer ? output.answer : "(no answer found)";
}

async function start(): Promise<void> {
  let bundle: DemoBundle;
  try {
    bundle = await fetchJson<DemoBundle>("./data/helm-lite.json");
  } catch (error) {
    app.append(
      h(
        "p",
        { class: "callout", role: "alert" },
        `The recorded data could not be loaded. ${String(error)}`,
      ),
    );
    return;
  }
  const cases = new Map(bundle.cases.map((item) => [item.caseId, item]));
  const criticalIds = bundle.cases
    .filter((item) => item.severity === "critical")
    .map((item) => item.caseId);
  const state = {
    baseline: PRESETS[0]!.baseline,
    candidate: PRESETS[0]!.candidate,
    retries: 1,
    strict: false,
    filter: "all",
  };

  const modelOptions = (selected: string): HTMLOptionElement[] =>
    bundle.models.map((model) =>
      h("option", { value: model.id, selected: model.id === selected }, model.label),
    );
  const baselineSelect = h("select", { id: "baseline" }, ...modelOptions(state.baseline));
  const candidateSelect = h("select", { id: "candidate" }, ...modelOptions(state.candidate));
  const retriesSelect = h(
    "select",
    { id: "retries" },
    ...[0, 1, 2, 3].map((value) =>
      h("option", { value, selected: value === state.retries }, String(value)),
    ),
  );
  const strictBox = h("input", { type: "checkbox", id: "strict" });
  const presetButtons = PRESETS.map((preset) =>
    h("button", { type: "button", class: "preset", "data-preset": preset.label }, preset.label),
  );

  const gateCard = h("section", { class: "card", id: "gate", "aria-live": "polite" });
  const evidenceCard = h("section", { class: "card", id: "evidence" });
  const tamperResult = h("div", { id: "tamper-result", "aria-live": "polite" });

  app.append(
    h(
      "section",
      { class: "card" },
      h("h2", {}, "Pick the baseline and the candidate"),
      h(
        "p",
        { class: "sub" },
        `${bundle.cases.length} frozen cases from three workflows, recorded for ${bundle.models.length} model revisions on exactly the same inputs. ${criticalIds.length} cases are marked critical before any comparison is made.`,
      ),
      h(
        "div",
        { class: "controls" },
        h("label", {}, "Pinned baseline", baselineSelect),
        h("label", {}, "Candidate", candidateSelect),
        h("label", {}, "Retries configured", retriesSelect),
        h("label", {}, strictBox, " Treat every case as critical"),
      ),
      h(
        "div",
        { class: "controls", role: "group", "aria-label": "Example pairs" },
        ...presetButtons,
      ),
    ),
    gateCard,
    evidenceCard,
    h(
      "section",
      { class: "card", id: "tamper" },
      h("h2", {}, "Does the gate refuse bad evidence?"),
      h(
        "p",
        { class: "sub" },
        "Each button damages an in-memory copy of the recorded files for the pair selected above, then runs the real engine. The recordings shown elsewhere on this page are never altered.",
      ),
      h(
        "div",
        { class: "controls" },
        h("button", { type: "button", id: "t-input" }, "Change one input by a space"),
        h("button", { type: "button", id: "t-missing" }, "Delete a critical recording"),
        h("button", { type: "button", id: "t-timeout" }, "Time out a critical case"),
        h("button", { type: "button", id: "t-markup" }, "Inject markup into an answer"),
      ),
      tamperResult,
    ),
    h(
      "section",
      { class: "card" },
      h("h2", {}, "How the recorded data was prepared"),
      h(
        "p",
        {},
        `Answers are extracted from each recorded completion with HELM's own final-number rule (GSM8K) or by requiring a single letter A to D (multiple choice). The extracted pass or fail agrees with HELM's published metric on ${fmtInt(bundle.validation.agree)} of ${fmtInt(bundle.validation.instances)} recorded completions. Critical cases are the first 6 math, 5 knowledge and 4 commonsense cases in a fixed hash order of the case id.`,
      ),
    ),
  );

  let current: GateReport;
  const optionsNow = (): BundleOptions => ({
    baseline: state.baseline,
    candidate: state.candidate,
    retries: state.retries,
    allCritical: state.strict,
  });

  function renderGate(): void {
    current = compareBundle(bundle, optionsNow());
    const decision = DECISIONS[current.decision];
    const c = current.counts;
    const passesOf = (side: "baseline" | "candidate", only?: string): number =>
      current.cases
        .filter((item) => !only || item.severity === only)
        .filter((item) =>
          side === "baseline"
            ? item.outcome === "passing" || item.outcome === "newly_failing"
            : item.outcome === "passing" || item.outcome === "fixed",
        ).length;
    const totalCases = current.cases.length;
    const criticalTotal = current.cases.filter((item) => item.severity === "critical").length;
    const stat = (key: string, label: string, value: string | number, note?: string): HTMLElement =>
      h(
        "div",
        { class: "stat", "data-key": key },
        h("div", { class: "label" }, label),
        h("div", { class: "value" }, String(value)),
        note ? h("div", { class: "note" }, note) : null,
      );

    gateCard.replaceChildren(
      h("h2", {}, "Release gate"),
      h(
        "p",
        {},
        h(
          "span",
          { class: `pill ${decision.pill}`, id: "decision", "data-decision": current.decision },
          `${decision.icon} ${decision.label}`,
        ),
        ` exit code ${current.exitCode} · ${state.baseline} to ${state.candidate}`,
      ),
      h("p", { class: "sub" }, current.recovery),
      h(
        "div",
        { class: "stats" },
        stat(
          "critical",
          "Critical regressions",
          current.criticalRegressions.length,
          "blocks the release",
        ),
        stat(
          "newly_failing",
          "Newly failing",
          c.newlyFailing,
          "passed on baseline, fail on candidate",
        ),
        stat("fixed", "Fixed", c.fixed, "failed on baseline, pass on candidate"),
        stat(
          "continuously_failing",
          "Continuously failing",
          c.continuouslyFailing,
          "known gaps, not new",
        ),
        stat("passing", "Passing on both", c.passing),
        stat(
          "inconclusive",
          "Inconclusive or quarantined",
          c.inconclusive + c.quarantined,
          "missing, timeout or error",
        ),
      ),
      h(
        "p",
        { id: "totals" },
        `All cases passing: baseline ${passesOf("baseline")}/${totalCases}, candidate ${passesOf("candidate")}/${totalCases}. Critical cases passing: baseline ${passesOf("baseline", "critical")}/${criticalTotal}, candidate ${passesOf("candidate", "critical")}/${criticalTotal}.`,
      ),
      current.criticalRegressions.length > 0
        ? h(
            "ul",
            { id: "critical-list" },
            ...current.criticalRegressions.map((item) => {
              const found = current.cases.find((entry) => entry.caseId === item.caseId);
              const failure = found?.candidate.failures[0];
              return h(
                "li",
                {},
                h("span", { class: "mono" }, item.caseId),
                ` (${item.workflowId}): expected ${failure?.expected ?? "?"}, candidate gave ${failure?.actual ?? "?"}`,
              );
            }),
          )
        : document.createDocumentFragment(),
      h(
        "div",
        { class: "controls" },
        h("button", { type: "button", id: "dl-json" }, "Download gate.json"),
        h("button", { type: "button", id: "dl-html" }, "Download gate.html (escaped text)"),
      ),
    );
    gateCard
      .querySelector("#dl-json")
      ?.addEventListener("click", () =>
        download("gate.json", "application/json", `${JSON.stringify(current, null, 2)}\n`),
      );
    gateCard
      .querySelector("#dl-html")
      ?.addEventListener("click", () =>
        download("gate.html", "text/html", renderHtml(renderSummary(current))),
      );
    gateCard.append(
      h(
        "details",
        {},
        h("summary", {}, "CI job summary for this decision"),
        h("pre", { class: "mono", id: "ci-summary" }, renderCiSummary(current)),
      ),
    );
    renderEvidence();
  }

  function renderEvidence(): void {
    const rows = current.cases.filter(
      (item) => state.filter === "all" || item.outcome === state.filter,
    );
    const filter = h(
      "select",
      { id: "filter", "aria-label": "Filter cases by outcome" },
      h(
        "option",
        { value: "all", selected: state.filter === "all" },
        `All outcomes (${current.cases.length})`,
      ),
      ...OUTCOMES.map(([value, label]) =>
        h(
          "option",
          { value, selected: state.filter === value },
          `${label} (${current.cases.filter((item) => item.outcome === value).length})`,
        ),
      ),
    );
    filter.addEventListener("change", () => {
      state.filter = filter.value;
      renderEvidence();
    });
    const body = h("tbody");
    for (const item of rows) {
      const meta = OUTCOMES.find(([value]) => value === item.outcome)!;
      const input = cases.get(item.caseId)?.input as
        { question: string; choices?: Record<string, string> } | undefined;
      const detail = h("tr", { hidden: true }, h("td", { colspan: 6 }, evidenceBlock(item, input)));
      const toggle = h("button", { type: "button", "aria-expanded": "false" }, "Evidence");
      toggle.addEventListener("click", () => {
        detail.hidden = !detail.hidden;
        toggle.setAttribute("aria-expanded", String(!detail.hidden));
      });
      body.append(
        h(
          "tr",
          { "data-case": item.caseId, "data-outcome": item.outcome },
          h(
            "td",
            {},
            h(
              "span",
              { class: `pill ${meta[2]}` },
              `${meta[2] === "good" ? "✓" : meta[2] === "bad" ? "✕" : "!"} ${meta[1]}`,
            ),
          ),
          h("td", {}, item.severity),
          h("td", { class: "mono" }, item.caseId),
          h("td", { class: "mono" }, String(cases.get(item.caseId)?.assertions[0]?.value ?? "")),
          h("td", { class: "mono" }, `${answerOf(item.baseline)} / ${answerOf(item.candidate)}`),
          h("td", {}, toggle),
        ),
        detail,
      );
    }
    evidenceCard.replaceChildren(
      h("h2", {}, "Per-case evidence"),
      h(
        "p",
        { class: "sub" },
        "Newly failing cases come first. Each row names the recorded files it was decided from.",
      ),
      h("div", { class: "controls" }, h("label", {}, "Show", filter)),
      h(
        "div",
        { class: "table-scroll" },
        h(
          "table",
          { class: "data", id: "cases" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              ...["Outcome", "Severity", "Case", "Expected", "Baseline / candidate", ""].map((t) =>
                h("th", {}, t),
              ),
            ),
          ),
          body,
        ),
      ),
    );
  }

  function evidenceBlock(
    item: CaseEvidence,
    input?: { question: string; choices?: Record<string, string> },
  ): HTMLElement {
    const side = (name: string, evidence: CaseEvidence["baseline"]): HTMLElement => {
      const output = evidence.output as { completion?: string } | null;
      return h(
        "div",
        {},
        h("strong", {}, `${name}: ${evidence.modelVersion ?? "missing"}`),
        h(
          "div",
          { class: "mono" },
          `status ${evidence.status}, attempts ${evidence.attempts.length}`,
        ),
        h("pre", { class: "mono" }, output?.completion ?? "(no recorded output)"),
      );
    };
    return h(
      "div",
      {},
      h("p", {}, h("strong", {}, "Why: "), item.reason, h("br"), item.recovery),
      h("p", {}, h("strong", {}, "Input: "), input?.question ?? ""),
      input?.choices
        ? h(
            "p",
            { class: "mono" },
            Object.entries(input.choices)
              .map(([k, v]) => `${k}) ${v}`)
              .join("  "),
          )
        : null,
      h("p", { class: "mono" }, `evidence: ${item.evidence.baseline} | ${item.evidence.candidate}`),
      h(
        "div",
        { class: "grid cols-2" },
        side("Baseline", item.baseline),
        side("Candidate", item.candidate),
      ),
    );
  }

  function showTamper(title: string, report: GateReport, extra: string): void {
    const decision = DECISIONS[report.decision];
    tamperResult.replaceChildren(
      h(
        "p",
        {},
        h("strong", {}, `${title}: `),
        h(
          "span",
          {
            class: `pill ${decision.pill}`,
            id: "tamper-decision",
            "data-decision": report.decision,
          },
          `${decision.icon} ${decision.label}`,
        ),
        ` exit code ${report.exitCode}`,
      ),
      h("p", { id: "tamper-detail" }, extra),
    );
  }

  const target = criticalIds[0]!;
  const runTamper = (kind: string): void => {
    const base = optionsNow();
    if (kind === "input") {
      const report = compareBundle(bundle, {
        ...base,
        transform: {
          inputBytes: (id, bytes) => (id === target ? new Uint8Array([...bytes, 32]) : bytes),
        },
      });
      showTamper("Input changed", report, report.reasons[0] ?? "");
    } else if (kind === "missing") {
      const report = compareBundle(bundle, {
        ...base,
        transform: {
          recording: (side, id, rec) => (side === "candidate" && id === target ? null : rec),
        },
      });
      const found = report.cases.find((item) => item.caseId === target);
      showTamper(
        "Recording deleted",
        report,
        `${target}: ${found?.reason ?? ""}. No regression is claimed.`,
      );
    } else if (kind === "timeout") {
      const attempts = base.retries! + 1;
      const report = compareBundle(bundle, {
        ...base,
        transform: {
          recording: (side, id, rec) =>
            side === "candidate" && id === target
              ? {
                  ...rec,
                  status: "timeout",
                  output: undefined,
                  attempts: Array.from({ length: attempts }, (_, i) => ({
                    attempt: i + 1,
                    status: "timeout" as const,
                  })),
                }
              : rec,
        },
      });
      const found = report.cases.find((item) => item.caseId === target);
      showTamper(
        "Timeout",
        report,
        `${target}: ${found?.reason ?? ""}. Counted as ${found?.outcome}, not as a regression.`,
      );
    } else {
      const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
      const report = compareBundle(bundle, {
        ...base,
        transform: {
          recording: (side, id, rec) =>
            side === "candidate" && id === target
              ? { ...rec, output: { answer: "x", completion: hostile } }
              : rec,
        },
      });
      const html = renderHtml(renderSummary(report));
      const live = (html.match(/<(img|script)\b/gi) ?? []).length;
      const escaped = html.includes("&lt;img src=x onerror=");
      showTamper(
        "Markup in an answer",
        report,
        `Live img or script tags in the exported gate.html: ${live}. Escaped text present: ${escaped ? "yes" : "no"}.`,
      );
    }
  };
  for (const [id, kind] of [
    ["t-input", "input"],
    ["t-missing", "missing"],
    ["t-timeout", "timeout"],
    ["t-markup", "markup"],
  ] as const) {
    document.getElementById(id)?.addEventListener("click", () => runTamper(kind));
  }

  const sync = (): void => {
    baselineSelect.value = state.baseline;
    candidateSelect.value = state.candidate;
    tamperResult.replaceChildren();
    renderGate();
  };
  baselineSelect.addEventListener(
    "change",
    () => ((state.baseline = baselineSelect.value), sync()),
  );
  candidateSelect.addEventListener(
    "change",
    () => ((state.candidate = candidateSelect.value), sync()),
  );
  retriesSelect.addEventListener(
    "change",
    () => ((state.retries = Number(retriesSelect.value)), sync()),
  );
  strictBox.addEventListener("change", () => ((state.strict = strictBox.checked), sync()));
  PRESETS.forEach((preset, index) =>
    presetButtons[index]?.addEventListener("click", () => {
      state.baseline = preset.baseline;
      state.candidate = preset.candidate;
      sync();
    }),
  );
  renderGate();
}

void start();
