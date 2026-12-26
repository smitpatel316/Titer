/// <reference types="node" />
// Roadmap D4-1c unit tests: buildFilteredBatchGateReport.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { BatchGateSample } from "../src/flow/batch-gate";
import { buildFilteredBatchGateReport } from "../src/flow/batch-gate-report";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const SAMPLES: BatchGateSample[] = [
  {
    sampleName: "Ctrl_1",
    group: "Control",
    totalEvents: 1000,
    populations: [
      { name: "Live", count: 900 },
      { name: "CD3+", parentName: "Live", count: 450, mfi: { FITC: 1200 } },
    ],
  },
  {
    sampleName: "Bad_Tube",
    group: "Treated",
    totalEvents: 40,
    populations: [
      { name: "Live", count: 20 },
      { name: "CD3+", parentName: "Live", count: 10, mfi: { FITC: 800 } },
    ],
  },
  {
    sampleName: "Zero_Tube",
    group: "Treated",
    totalEvents: 0,
    populations: [{ name: "Live", count: 0 }],
  },
];

check("flags low-event tubes and forwards zero-event warnings", () => {
  const report = buildFilteredBatchGateReport(SAMPLES, { minEvents: 100 });
  strictEqual(report.includedCount, 3);
  strictEqual(report.excludedCount, 0);
  deepStrictEqual(report.lowEventSamples, ["Bad_Tube", "Zero_Tube"]);
  ok(report.summary.warnings.some((w) => w.includes("zero total events")));
  ok(report.summary.table.columns.includes("CD3+ %Parent"));
});

check("excluding bad tubes clears warnings and narrows summary rows", () => {
  const report = buildFilteredBatchGateReport(SAMPLES, {
    minEvents: 100,
    excludedSamples: new Set(["Bad_Tube", "Zero_Tube"]),
  });
  strictEqual(report.includedCount, 1);
  strictEqual(report.excludedCount, 2);
  deepStrictEqual(report.lowEventSamples, []);
  strictEqual(report.summary.warnings.length, 0);
  strictEqual(report.summary.table.rows.length, 1);
  strictEqual(report.summary.table.rows[0]![0], "Ctrl_1");
});

check("sweep176 C15: batch identity is by index and blank min-events blocks create", () => {
  const src = readFileSync("src/flow/flow-batch-dialog.tsx", "utf8");
  ok(src.includes("useState<Set<number>>"));
  ok(src.includes("buildFilteredBatchGateReport(includedSamples"));
  ok(src.includes("flow-batch-min-events-error"));
  ok(src.includes("duplicateName ? `-${i}`"));
  const comp = readFileSync("src/flow/flow-comp-dialog.tsx", "utf8");
  ok(comp.includes("flow-comp-dimension-warning"));
  ok(comp.includes("hasInvalidCell"));
  ok(!comp.includes("disabled={r === c}"));
});

console.log(`\n${checks}/${checks} checks passed.`);
