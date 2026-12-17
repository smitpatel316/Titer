/// <reference types="node" />
// Pin tests for plane5/batch-dialog: the Batch Analyze UI dialog's logic
// and its collected-results node, stacked on #140 (planner/store, via
// #162's branch). The dialog itself is React; what is pinned here is
// everything it delegates to: the async collector that runs created
// analyses to completion (collectBatchOutcomes), the collected-results
// table shape it lands (batchResultsTableData), the dry-run preview
// (planBatchAnalysis must not mutate the content it previews), and the
// wiring source pins (selector kind, lazy dialog, sidebar menu).
//
// Run: `node --import tsx tests/plane5/batch-dialog.ts`
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  batchResultsTableData,
  collectBatchOutcomes,
  planBatchAnalysis,
  type BatchReport,
} from "../../src/lib/batch-analysis";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../../src/stats/types";
import type { ProjectNode, TableData } from "../../src/store/types";

const report: BatchReport = {
  analysisType: "anova",
  created: [
    { tableId: "t1", tableName: "One", analysisId: "a1", analysisName: "One-way ANOVA" },
    { tableId: "t2", tableName: "Two", analysisId: "a2", analysisName: "One-way ANOVA" },
    { tableId: "t3", tableName: "Three", analysisId: "a3", analysisName: "One-way ANOVA" },
    { tableId: "t4", tableName: "Four", analysisId: "a4", analysisName: "One-way ANOVA" },
  ],
  skipped: [{ tableId: "t9", tableName: "Nine", reason: "has no numeric data" }],
};

const okOutcome = (p: number): AnalysisOutcome =>
  ({ stats: [{ label: "P value", value: p, p: true }], groups: [] }) as unknown as AnalysisOutcome;

// ── 1. Collector: ok / error-outcome / throw / vanished-table ────────────
{
  const calls: string[] = [];
  const outcomes = await collectBatchOutcomes(report, {
    resolve: (created) => {
      if (created.analysisId === "a4") return { error: `table “${created.tableName}” no longer exists` };
      return {
        data: { columns: ["Title", "X"], rows: [["", "1"]] },
        analysisType: "anova",
        params: {} as AnalysisParams,
      };
    },
    run: async (type: AnalysisType, _data: TableData, _params: AnalysisParams) => {
      calls.push(type);
      // Identify the analysis by call order.
      const n = calls.length;
      if (n === 1) return okOutcome(0.01);
      if (n === 2) return { error: "boom from runner" } as unknown as AnalysisOutcome;
      throw new Error("kaboom");
    },
  });
  deepStrictEqual(calls, ["anova", "anova", "anova"], "collector runs sequentially, a4 resolved as error without running");
  const a1 = outcomes.get("a1");
  ok(a1 && "stats" in a1, "a1 outcome collected");
  strictEqual(a1 && "stats" in a1 ? a1.stats?.[0]?.value : null, 0.01, "a1 outcome collected");
  const errOf = (id: string): string | null => {
    const o = outcomes.get(id);
    return o && "error" in o ? o.error : null;
  };
  strictEqual(errOf("a2"), "boom from runner", "a2 error text preserved");
  strictEqual(errOf("a3"), "kaboom", "a3 throw captured as its row's error (batch not aborted)");
  strictEqual(errOf("a4"), "table “Four” no longer exists", "a4 vanished-table error collected");

  // The collected-results table the dialog lands from these outcomes.
  const data = batchResultsTableData(report, outcomes);
  deepStrictEqual(data.columns, ["Title", "Table", "Analysis", "Status", "P values"], "results table columns");
  strictEqual(data.rows[0][3], "ok", "a1 row ok");
  strictEqual(data.rows[0][4], "0.01", "a1 row carries the P value");
  strictEqual(data.rows[1][3], "error: boom from runner", "a2 row error");
  strictEqual(data.rows[2][3], "error: kaboom", "a3 row error");
  strictEqual(data.rows[3][3], "error: table “Four” no longer exists", "a4 row error");
  console.log("ok - collector outcomes land as results-table rows");
}

// ── 2. Missing outcome reads "not computed", never blank ─────────────────
{
  const data = batchResultsTableData(report, new Map());
  ok(data.rows.every((r) => r[3] === "not computed"), "no outcomes -> every row says not computed");
  ok(data.rows.every((r) => r[4] === null), "no outcome -> no P values invented");
  console.log("ok - uncomputed rows are explicit");
}

// ── 3. Preview dry-run does not mutate the content it previews ───────────
{
  const mkTable = (id: string, name: string): ProjectNode => ({
    id,
    type: "table",
    name,
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "A", "B"], rows: [["", "1", "4"], ["", "2", "5"], ["", "3", "6"]] },
  });
  const nodes: Record<string, ProjectNode> = { t1: mkTable("t1", "One"), t2: mkTable("t2", "Two") };
  const childOrder: Record<string, string[]> = { t1: [], t2: [] };
  const before = JSON.stringify({ nodes, childOrder });
  const planned = planBatchAnalysis({ nodes, childOrder }, "descriptive-statistics", {}, ["t1", "t2"], undefined, () => "preview");
  strictEqual(planned.report.created.length, 2, "preview sees both targets offered");
  strictEqual(JSON.stringify({ nodes, childOrder }), before, "preview leaves the live content untouched");
  console.log("ok - preview is a pure dry run");
}

// ── 4. Wiring source pins ────────────────────────────────────────────────
{
  const store = readFileSync("src/store/use-project-store.tsx", "utf8");
  ok(store.includes('{ kind: "batch-analyze"; tableId: string }'), "selector kind exists");
  const shell = readFileSync("src/components/app-shell.tsx", "utf8");
  ok(shell.includes('"batch-analyze"') && shell.includes("BatchAnalyzeDialog"), "app-shell lazy-loads + mounts the dialog");
  const sidebar = readFileSync("src/components/project-sidebar.tsx", "utf8");
  ok(sidebar.includes('"Batch Analyze…"') && sidebar.includes('kind: "batch-analyze"'), "sidebar menu opens the dialog");
  const dialog = readFileSync("src/components/batch-analyze-dialog.tsx", "utf8");
  for (const needle of [
    "batchRunAnalysis(",
    "planBatchAnalysis(",
    "collectBatchOutcomes(",
    "batchResultsTableData(report, outcomes)",
    'createTableWithDataInTab(originTabId, "column"',
    '"Batch results"',
  ]) {
    ok(dialog.includes(needle), `dialog delegates via ${needle}`);
  }
  console.log("ok - dialog wiring pins");
}

console.log("plane5 batch-dialog: all pins pass");
// No webR is booted by this pin.
process.exit(0);
