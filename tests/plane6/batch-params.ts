/// <reference types="node" />
// Pin tests for plane6/batch-params: per-test parameter editing in the
// Batch Analyze dialog (plane5 #175's named remainder: the dialog ran
// default params only). Stacked on #175 (plane5/batch-dialog).
//
// The dialog edits the test's SCALAR settings — choice lists (narrowed
// per type by PARAM_CHOICES, as the MCP validator narrows them),
// yes/no flags and bounded numbers (batchParamFields) — because those
// mean the same thing on every target table. Dataset-naming params
// (sets, y, groupBy, column lists…) are per-table choices: sharing one
// across tables would pick wrong columns elsewhere, so they stay
// per-table defaults and remain editable on each created analysis.
// Invalid settings refuse loudly: planBatchAnalysis throws the
// validator's joined errors before planning, which is exactly what
// drives the dialog preview error + disabled Apply.
//
// Run: `node --import tsx tests/plane6/batch-params.ts`
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  batchParamFields,
  collectBatchOutcomes,
  planBatchAnalysis,
  type BatchReport,
} from "../../src/lib/batch-analysis";
import { ANOVA_POSTHOCS, TAILS } from "../../src/stats/types";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../../src/stats/types";
import type { ProjectNode, TableData } from "../../src/store/types";

const field = (type: AnalysisType, key: string) => {
  const f = batchParamFields(type).find((x) => x.key === key);
  ok(f, `${type} offers a batch field for “${key}”`);
  return f!;
};
const noField = (type: AnalysisType, key: string) =>
  strictEqual(batchParamFields(type).find((x) => x.key === key), undefined, `${type} must not offer “${key}”`);

// ── 1. Field derivation: scalar kinds only, choices narrowed ─────────────
{
  const posthoc = field("anova", "posthoc");
  strictEqual(posthoc.kind, "choice", "posthoc is a choice field");
  deepStrictEqual([...(posthoc.choices ?? [])], [...ANOVA_POSTHOCS], "anova posthoc narrowed to its own family");
  ok(!(posthoc.choices ?? []).includes("dunn"), "rank-family posthoc not offered on anova");
  strictEqual(posthoc.defaultValue, "none", "anova posthoc default surfaced");
  strictEqual(field("anova", "equalSd").kind, "yesno", "equalSd is a yes/no field");
  strictEqual(field("anova", "effectSizes").kind, "yesno", "effectSizes is a yes/no field");
  noField("anova", "sets");
  noField("anova", "control");
  noField("anova", "compared");

  const tails = field("compare-two-groups", "tails");
  deepStrictEqual([...(tails.choices ?? [])], [...TAILS], "tails choices");
  strictEqual(field("compare-two-groups", "paired").kind, "yesno", "paired is a yes/no field");
  strictEqual(field("compare-two-groups", "gaussian").defaultValue, true, "gaussian default surfaced");
  noField("compare-two-groups", "groupBy");
  noField("compare-two-groups", "response");
  noField("compare-two-groups", "sets");

  const q = field("outliers", "q");
  strictEqual(q.kind, "number", "q is a number field");
  strictEqual(q.min, 0.01, "q lower bound from PARAMS limits");
  strictEqual(q.max, 50, "q upper bound from PARAMS limits");
  strictEqual(field("outliers", "method").defaultValue, "rout", "outliers method default surfaced");

  deepStrictEqual(batchParamFields("descriptive-statistics"), [], "sets-only test offers no scalar fields");
  console.log("ok - batchParamFields offers scalar settings only, choices narrowed");
}

// ── 2. Valid settings land on the planned nodes ──────────────────────────
{
  const mkTable = (id: string, name: string): ProjectNode => ({
    id,
    type: "table",
    name,
    parentId: null,
    tableType: "column",
    data: {
      columns: ["Title", "A", "B", "C"],
      rows: [["", "1", "4", "7"], ["", "2", "5", "8"], ["", "3", "6", "9"]],
    },
  });
  const nodes: Record<string, ProjectNode> = { t1: mkTable("t1", "One"), t2: mkTable("t2", "Two") };
  const childOrder: Record<string, string[]> = { t1: [], t2: [] };
  const params = { posthoc: "tukey", effectSizes: true } as AnalysisParams;
  let seq = 0;
  const planned = planBatchAnalysis({ nodes, childOrder }, "anova", params, ["t1", "t2"], undefined, () => `x${++seq}`);
  strictEqual(planned.report.created.length, 2, "both targets planned");
  for (const c of planned.report.created) {
    deepStrictEqual(planned.nodes[c.analysisId]?.analysisParams, params, "created node carries the dialog settings");
  }
  console.log("ok - dialog settings land verbatim on every created analysis");
}

// ── 3. Invalid settings refuse loudly before planning ────────────────────
{
  const mkTable = (id: string, name: string): ProjectNode => ({
    id,
    type: "table",
    name,
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "A", "B"], rows: [["", "1", "4"], ["", "2", "5"], ["", "3", "6"]] },
  });
  const content = { nodes: { t1: mkTable("t1", "One") }, childOrder: { t1: [] as string[] } };
  let threw = "";
  try {
    planBatchAnalysis(content, "anova", { posthoc: "dunn" } as AnalysisParams, ["t1"]);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  ok(/posthoc/.test(threw) && /must be one of/.test(threw), `cross-family posthoc refused by name: ${threw}`);

  threw = "";
  try {
    planBatchAnalysis(content, "outliers", { q: 999 } as AnalysisParams, ["t1"]);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  ok(/“q” must be between 0.01 and 50/.test(threw), `out-of-range number refused by name: ${threw}`);
  console.log("ok - invalid settings throw before anything is planned (the preview's loud refusal)");
}

// ── 4. The collector runs the settings the created node carries ──────────
// The dialog's resolve reads each created node's stored analysisParams
// (not a hard-coded {}), so the collected run uses the settings Apply
// stored. Pinned here at the collector seam the dialog wires.
{
  const report: BatchReport = {
    analysisType: "anova",
    created: [{ tableId: "t1", tableName: "One", analysisId: "a1", analysisName: "One-way ANOVA" }],
    skipped: [],
  };
  const seen: AnalysisParams[] = [];
  const outcomes = await collectBatchOutcomes(report, {
    resolve: () => ({
      data: { columns: ["Title", "X"], rows: [["", "1"]] } as TableData,
      analysisType: "anova",
      params: { posthoc: "tukey" } as AnalysisParams,
    }),
    run: async (_type: AnalysisType, _data: TableData, params: AnalysisParams) => {
      seen.push(params);
      return { stats: [{ label: "P value", value: 0.01 }], groups: [] } as unknown as AnalysisOutcome;
    },
  });
  deepStrictEqual(seen, [{ posthoc: "tukey" }], "runner received the created node's settings, not {}");
  const a1 = outcomes.get("a1");
  ok(a1 && "stats" in a1, "a1 outcome collected");
  strictEqual(a1 && "stats" in a1 ? a1.stats?.[0]?.value : null, 0.01, "outcome collected under the dialog settings");
  console.log("ok - collected runs use the created analyses' stored settings");
}

// ── 5. Dialog wiring source pins ─────────────────────────────────────────
{
  const src = readFileSync(new URL("../../src/components/batch-analyze-dialog.tsx", import.meta.url), "utf8");
  ok(src.includes("batchParamFields(testType)"), "dialog derives its fields from batchParamFields");
  ok(src.includes("batchRunAnalysis(testType, paramValues as AnalysisParams"), "Apply dispatches the edited settings");
  ok(
    src.includes("planBatchAnalysis(\n        { nodes, childOrder },\n        testType,\n        paramValues as AnalysisParams"),
    "preview plans with the edited settings (same planner Apply uses)",
  );
  ok(
    src.includes("nodesRef.current[created.analysisId]"),
    "collector resolve reads the created node's stored params",
  );
  ok(!src.includes("params: {} }"), "no hard-coded empty params left in the collector resolve");
  ok(!src.includes("batchRunAnalysis(testType, {}"), "no hard-coded empty params left in Apply");
  console.log("ok - dialog wiring: fields, preview, Apply and collector all carry the settings");
}

console.log("plane6 batch-params: all pins pass");
