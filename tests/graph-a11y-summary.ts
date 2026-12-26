/// <reference types="node" />
// Q6-5 regression tests: structured accessible graph summaries for screen readers.
// Run: node --import tsx tests/graph-a11y-summary.ts
import { ok, strictEqual } from "node:assert/strict";
import {
  buildGraphSummaryRows,
  describeGraphForScreenReader,
  drawnGraphSets,
} from "../src/views/graphs/graph-a11y";
import type { TableData } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("buildGraphSummaryRows computes exact n, min, max, mean, median", () => {
  const data: TableData = {
    columns: ["Title", "Control", "Treated", "Empty"],
    rows: [
      ["1", "10", "2", ""],
      ["2", "20", "4", null],
      ["3", "30", "6", ""],
      ["4", "40", "20", ""],
    ],
  };
  const rows = buildGraphSummaryRows(data);
  strictEqual(rows.length, 3);
  strictEqual(rows[0]!.series, "Control");
  strictEqual(rows[0]!.n, 4);
  strictEqual(rows[0]!.min, 10);
  strictEqual(rows[0]!.max, 40);
  strictEqual(rows[0]!.mean, 25);
  strictEqual(rows[0]!.median, 25);

  strictEqual(rows[1]!.series, "Treated");
  strictEqual(rows[1]!.median, 5);
  strictEqual(rows[2]!.n, 0);
  strictEqual(rows[2]!.mean, null);
});

check("describeGraphForScreenReader includes title, axes, and truncates >8 series", () => {
  const cols = ["Title", ...Array.from({ length: 12 }, (_, i) => `S${i + 1}`)];
  const data: TableData = {
    columns: cols,
    rows: [["R1", ...Array.from({ length: 12 }, (_, i) => String(i + 1))]],
  };
  const desc = describeGraphForScreenReader({
    title: "Multi-Marker Screen",
    graphType: "mean-error",
    xLabel: "Marker",
    yLabel: "Expression",
    data,
  });
  ok(desc.ariaLabel.includes("Multi-Marker Screen"));
  ok(desc.ariaLabel.includes("12 series"));
  ok(desc.longDescription.includes("X axis: Marker"));
  ok(desc.longDescription.includes("Y axis: Expression"));
  strictEqual(desc.truncatedSeries, 4);
  ok(desc.longDescription.includes("4 additional series"));
});

check("describeGraphForScreenReader handles empty table cleanly", () => {
  const desc = describeGraphForScreenReader({
    graphType: "xy-scatter",
    data: { columns: ["Title"], rows: [] },
  });
  ok(desc.ariaLabel.includes("Untitled graph"));
  ok(desc.longDescription.includes("No data series available."));
});


check("sweep173 C5: XY summary excludes X; overflow-safe mean/median; maxSeries clamped", () => {
  const xy: TableData = {
    columns: ["Title", "Dose", "Response"],
    rows: [["a", "1", "1e308"], ["b", "2", "1e308"]],
  };
  const rows = buildGraphSummaryRows(xy, "xy");
  strictEqual(rows.length, 1);
  strictEqual(rows[0]!.series, "Response");
  ok(Number.isFinite(rows[0]!.mean!), "mean of two 1e308 must be finite");
  ok(Number.isFinite(rows[0]!.median!), "median of two 1e308 must be finite");
  const desc = describeGraphForScreenReader({ graphType: "xy-scatter", data: xy, tableType: "xy", maxSeriesInSummary: -3 });
  strictEqual(desc.truncatedSeries, 1);
});

check("sweep176 C2: summary describes drawn sets, hidden series, derived columns, axes and row count", () => {
  const data: TableData = {
    columns: ["Title", "Control", "Treated", "Hidden"],
    rows: [
      ["1", "10", "2", "100"],
      ["2", "20", "4", "200"],
    ],
  };
  const column = (name: string, values: number[]) => ({
    name,
    cells: values.map(String),
    byRow: values,
    values,
    rows: values.map((_, i) => i),
  });
  const control = column("Control", [10, 20]);
  const treated = column("Treated", [2, 4]);
  const hidden = column("Hidden", [100, 200]);
  const dataset = {
    titles: ["1", "2"],
    columns: [control, treated, hidden],
    numeric: [control, treated, hidden],
    sets: [
      { name: "Control", columns: [control] },
      { name: "Treated", columns: [treated] },
      { name: "Hidden", columns: [hidden] },
    ],
    nested: [],
    summary: null,
  } as never;
  const drawn = drawnGraphSets(dataset, "column", ["Control", "Treated"], [control, treated]);
  const desc = describeGraphForScreenReader({
    title: "Drawn only",
    graphType: "mean-error",
    xLabel: "Group",
    yLabel: "Signal",
    data,
    drawnSets: drawn,
    rowCount: 2,
  });
  ok(desc.longDescription.includes("2 rows"));
  ok(desc.longDescription.includes("X axis: Group"));
  ok(desc.longDescription.includes("Y axis: Signal"));
  ok(desc.longDescription.includes("Control"));
  ok(!desc.longDescription.includes("Hidden"));

  const derivedColumn = column("log2FC", [1.5, -2]);
  const derived = drawnGraphSets(dataset, "column", ["log2FC"], [derivedColumn]);
  strictEqual(derived.length, 1);
  strictEqual(derived[0]!.name, "log2FC");
});

console.log(`\n${passed}/${passed} checks passed.`);
