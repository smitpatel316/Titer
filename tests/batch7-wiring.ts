// Batch 7 wiring pins: drug-synergy analysis + heatmap graph,
// PlateImportDialog / AiTurnCard / export-preflight shell+menu+MCP.
import { readFileSync } from "node:fs";
import { strictEqual, ok } from "node:assert";
import { runDrugSynergyAnalysis, synergyInputFromColumns } from "../src/stats/grouped/drug-synergy-run";
import { synergyHeatmap } from "../src/views/graphs/synergy-heatmap";
import type { Column } from "../src/lib/dataset";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok - ${name}`);
};
const read = (p: string) => readFileSync(p, "utf8");

// Grouped dose matrix: rows drug A 0/1/10, groups drug B 0/1/10.
const col = (set: string, vals: number[]): Column =>
  ({ name: `${set}:Y1`, set, cells: vals.map(String), byRow: vals, values: vals, rows: vals.map((_, i) => i) }) as Column;
const columns = [col("0", [0, 20, 60]), col("1", [15, 55, 85]), col("10", [50, 85, 98])];
const titles = ["0", "1", "10"];

const input = synergyInputFromColumns(columns, titles);
check("synergy input parses dose matrix", () => {
  ok(!("error" in input));
  if (!("error" in input)) {
    strictEqual(input.dosesA.join(","), "0,1,10");
    strictEqual(input.dosesB.join(","), "0,1,10");
    strictEqual(input.matrix[1]![1], 55);
  }
});

const bad = synergyInputFromColumns([col("control", [0, 1]), col("1", [2, 3])], ["0", "1"]);
check("synergy input names non-numeric group title", () => {
  ok("error" in bad && bad.error.includes('"control"'));
});

const outcome = await runDrugSynergyAnalysis(columns, {}, titles);
check("synergy analysis reports four models", () => {
  ok(!("error" in outcome));
  if (!("error" in outcome)) {
    strictEqual(outcome.testType, "drug-synergy");
    ok(outcome.stats.some((s) => s.label === "Bliss mean synergy score"));
    ok(outcome.stats.some((s) => s.label === "ZIP mean synergy score"));
    ok((outcome.notes ?? "").includes("Bliss:"));
  }
});

check("synergy heatmap graph builds a heatmap trace", () => {
  const fig = synergyHeatmap.build(columns, {} as never, (() => "#000") as never, titles);
  strictEqual((fig.data[0] as { type: string }).type, "heatmap");
  strictEqual(synergyHeatmap.label, "Synergy heatmap (Bliss)");
});

check("plate import dialog wired in shell + menu + selector", () => {
  ok(read("src/components/app-shell.tsx").includes("PlateImportDialog"));
  ok(read("src/components/app-shell.tsx").includes("createTableWithData(result.tableType"));
  ok(read("src/app-menu.ts").includes("Import Microplate with Plate Map"));
  ok(read("src/store/use-project-store.tsx").includes('"plate-import"'));
});

check("AiTurnCard wired in AI chat panel with revert", () => {
  const panel = read("src/components/ai-chat-panel.tsx");
  ok(panel.includes("AiTurnCard"));
  ok(panel.includes("captureAiTurnSnapshot"));
  ok(panel.includes("summarizeAiTurnDiff"));
  ok(panel.includes("applyScript(restored)"));
});

check("export preflight wired in shell + menu + MCP", () => {
  ok(read("src/components/app-shell.tsx").includes("ExportPreflightDialog"));
  ok(read("src/app-menu.ts").includes("Export Print Preflight"));
  ok(read("src/components/export-preflight-dialog.tsx").includes("inspectExportPreflight"));
  ok(read("src-tauri/src/mcp/tools_graphs.rs").includes("titer_inspect_export_preflight"));
  ok(read("src/store/mcp-dispatch.ts").includes('"export-preflight"'));
  ok(read("src/store/mcp-export.ts").includes("executeExportPreflight"));
});

console.log(`batch7-wiring: ${passed} passed`);
