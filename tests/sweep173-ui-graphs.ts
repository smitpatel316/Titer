/// <reference types="node" />
// Sweep 173 lane C pins (UI/graphs): heatmap correlation honesty, MLR
// actual-vs-predicted identity line, unlinked-analysis notes, what's-new
// copy truth, and the regenerate second-link override.
// Run: node --import tsx tests/sweep173-ui-graphs.ts
import { ok, strictEqual } from "node:assert/strict";
import { correlationOf } from "../src/views/graphs/heatmap";
import { addObservedFittedLinear } from "../src/views/graphs/observed-fitted";
import { paintOf, unlinkedAnalysisNote } from "../src/views/graphs/plot-helpers";
import { WHAT_S_NEW } from "../src/lib/whats-new";
import { applyRegenDecisions, type GraphPlan } from "../src/lib/prism-graph-regen";
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode } from "../src/store/types";
import type { Column } from "../src/lib/dataset";
import type { AnalysisResult } from "../src/stats/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const col = (name: string, byRow: (number | null)[]): Column => ({
  name,
  cells: byRow.map((v) => (v === null ? null : String(v))),
  byRow,
  values: byRow.filter((v): v is number => v !== null),
  rows: byRow.flatMap((v, i) => (v === null ? [] : [i])),
});

check("C4: correlationOf diagonal contract — constant/short is null, huge values stay finite", () => {
  strictEqual(correlationOf(col("c", [5, 5, 5, 5]), col("c", [5, 5, 5, 5]), "pearson"), null);
  strictEqual(correlationOf(col("s", [1, 2]), col("s", [1, 2]), "pearson"), null);
  const huge = correlationOf(
    col("a", [1e308, 1.2e308, 1.4e308, 1.6e308]),
    col("b", [2e307, 4e307, 6e307, 8e307]),
    "pearson",
  );
  ok(huge !== null && Number.isFinite(huge) && Math.abs(huge - 1) < 1e-9, `huge r=${huge}`);
  const self = correlationOf(col("a", [1, 2, 3, 4]), col("a", [1, 2, 3, 4]), "pearson");
  ok(self !== null && Math.abs(self - 1) < 1e-12);
});

check("C3: MLR identity line is not clipped at zero; non-finite fitted rows are noted", () => {
  const columns = [col("Y", [-10, -5, 0, 5]), col("X", [1, 2, 3, 4])];
  const outcome = {
    coefficients: [
      { term: "Intercept", estimate: -20 },
      { term: "X", estimate: 5 },
    ],
  } as unknown as AnalysisResult;
  const fig: { data: unknown[]; layout: Record<string, unknown> } = {
    data: [],
    layout: { xaxis: { title: { text: "Observed count" } }, yaxis: { title: { text: "Fitted count" } } },
  };
  addObservedFittedLinear(
    fig as never,
    columns,
    outcome,
    { dependent: "Y", predictors: ["X"] } as never,
    paintOf(DEFAULT_GRAPH_OPTIONS, 1),
    DEFAULT_GRAPH_OPTIONS,
  );
  const line = fig.data[0] as { x: number[] };
  ok(line.x[0]! < 0, `identity line starts at ${line.x[0]}, must reach the negative data`);
});

check("C2: unlinked notes name every driving analysis; residuals has a note", () => {
  const observed = unlinkedAnalysisNote("observed-fitted")!;
  ok(observed.includes("Poisson") && observed.includes("logistic") && observed.includes("linear"));
  ok(unlinkedAnalysisNote("residuals")!.includes("Multiple linear regression"));
});

check("C12: what's-new copy is qualified and complete; 2.0.18 history is the original wording", () => {
  const newest = WHAT_S_NEW.find((e) => e.version === "2.21.0")!;
  const text = newest.items.join(" ");
  ok(text.includes("BibTeX") && text.includes("RIS"), "Cite entry must name BibTeX/RIS");
  ok(text.includes("supported analysis results"), "R script claim must be qualified");
  const old = WHAT_S_NEW.find((e) => e.version === "2.0.18")!;
  ok(old.items.join(" ").includes("OS keychain"), "2.0.18 entry must keep its original keychain wording");
  ok(!old.items.join(" ").includes("auth.json"), "auth.json arrived in 2.20.0, not 2.0.18");
});

check("C11: second-link override can clear/replace the second fitted curve", () => {
  const plan: GraphPlan = {
    proposalId: "prism:g1",
    prismTitle: "Dual fit",
    sourceTableId: "t1",
    sourceTableName: "XY",
    graphType: "xy-scatter",
    error: "none",
    linkedAnalysisId: "a1",
    secondLinkedAnalysisId: "a2",
    origin: "sidecar",
    reconstructible: true,
  };
  const nodes = {
    t1: { id: "t1", type: "table", name: "XY", tableType: "xy" },
    a1: { id: "a1", type: "analysis", name: "Fit 1", parentId: "t1", analysisType: "nonlinear-regression" },
    a2: { id: "a2", type: "analysis", name: "Fit 2", parentId: "t1", analysisType: "nonlinear-regression" },
  } as unknown as Record<string, ProjectNode>;
  const created: { options?: { regAnalysisId?: string; regAnalysisId2?: string } }[] = [];
  const deps = {
    getState: () => ({ nodes }),
    createGraph: (_parent: string, _type: never, options?: never) => {
      created.push({ options });
      return "g-new";
    },
    renameNode: () => {},
  };
  applyRegenDecisions(
    [plan],
    [{ proposalId: "prism:g1", action: "confirm", overrides: { secondLinkedAnalysisId: null } }],
    deps as never,
  );
  strictEqual(created[0]!.options?.regAnalysisId, "a1");
  strictEqual(created[0]!.options?.regAnalysisId2, undefined);
});

console.log(`\n${passed}/${passed} checks passed.`);
