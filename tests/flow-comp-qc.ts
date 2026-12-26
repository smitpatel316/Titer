/// <reference types="node" />
// D4-1b regression tests: spillover matrix QC auditor & compensation matrix dialog logic.
// Run: node --import tsx tests/flow-comp-qc.ts
import { ok, strictEqual } from "node:assert/strict";
import { auditSpilloverMatrix, formatSpilloverQcMarkdown } from "../src/flow/comp-qc";
import { computeSpilloverFromControls } from "../src/flow/comp-controls";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const CHANNELS = ["FITC", "PE", "PerCP", "APC"];
const VALID_MATRIX = [
  [1, 0.18, 0.04, 0.0],
  [0.02, 1, 0.22, 0.01],
  [0.0, 0.03, 1, 0.14],
  [0.0, 0.0, 0.05, 1],
];

check("valid 4-color spillover matrix passes QC with exact inverse M * M^-1 = I", () => {
  const report = auditSpilloverMatrix(CHANNELS, VALID_MATRIX);
  strictEqual(report.ok, true);
  strictEqual(report.invertible, true);
  strictEqual(report.issues.length, 0);
  ok(report.inverseMatrix !== null);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += VALID_MATRIX[i]![k]! * report.inverseMatrix[k]![j]!;
      const expected = i === j ? 1 : 0;
      ok(Math.abs(sum - expected) < 1e-9, `M*inv[${i},${j}] = ${sum}`);
    }
  }
  ok(formatSpilloverQcMarkdown(report).includes("Status: OK"));
});

check("singular matrix fails loudly with invertible=false and error issue", () => {
  const singular = [
    [1, 1],
    [1, 1],
  ];
  const report = auditSpilloverMatrix(["A", "B"], singular);
  strictEqual(report.invertible, false);
  strictEqual(report.inverseMatrix, null);
  strictEqual(report.ok, false);
  ok(report.issues.some((i) => i.severity === "error" && i.message.includes("singular")));
});

check("severe overlap (>0.85) and negative spillover produce warnings while staying invertible", () => {
  const report = auditSpilloverMatrix(["A", "B", "C"], [
    [1, 0.91, -0.04],
    [0.05, 1, 0.1],
    [0.0, 0.02, 1],
  ]);
  strictEqual(report.invertible, true);
  strictEqual(report.ok, false);
  ok(report.issues.some((i) => i.message.includes("Severe spectral overlap")));
  ok(report.issues.some((i) => i.message.includes("Negative spillover")));
});

check("integrates cleanly with computeSpilloverFromControls output", () => {
  const unstainedFitc = [10, 12, 9, 11, 10, 11, 10, 12, 9, 10];
  const unstainedPe = [10, 11, 10, 12, 9, 10, 11, 10, 11, 10];
  const res = computeSpilloverFromControls(
    [
      {
        fluorochrome: "FITC",
        channels: {
          FITC: [...unstainedFitc, 1010, 1012, 1009, 1011, 1010, 1011, 1010, 1012, 1009, 1010],
          PE: [...unstainedPe, 210, 211, 210, 212, 209, 210, 211, 210, 211, 210],
        },
      },
      {
        fluorochrome: "PE",
        channels: {
          FITC: [...unstainedFitc, 60, 62, 59, 61, 60, 61, 60, 62, 59, 60],
          PE: [...unstainedPe, 1010, 1011, 1010, 1012, 1009, 1010, 1011, 1010, 1011, 1010],
        },
      },
    ],
    {
      fluorochromes: ["FITC", "PE"],
      unstained: { FITC: unstainedFitc, PE: unstainedPe },
    },
  );
  if ("error" in res) throw new Error(res.error);
  const qc = auditSpilloverMatrix(res.spillover.fluorochromes, res.spillover.matrix);
  strictEqual(qc.invertible, true);
  strictEqual(qc.ok, true);
});

console.log(`\n${passed}/${passed} checks passed.`);
