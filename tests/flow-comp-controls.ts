/// <reference types="node" />
// D4-1 regression tests: single-stain spillover matrix solver & batch gating table.
// Run: node --import tsx tests/flow-comp-controls.ts
import { ok, strictEqual } from "node:assert/strict";
import {
  computeSpilloverFromControls,
  type CompControlTube,
} from "../src/flow/comp-controls";
import {
  buildBatchGateSummaryTable,
  type BatchGateSample,
} from "../src/flow/batch-gate";

// Deterministic PRNG (Mulberry32) so tests are 100% reproducible.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const FLUORS = ["FITC", "PE", "PerCP-Cy5.5", "APC"] as const;
// Asymmetric ground-truth spillover matrix (row i spills into col j).
const TRUE_S: number[][] = [
  [1.0, 0.18, 0.04, 0.005],
  [0.02, 1.0, 0.25, 0.01],
  [0.005, 0.03, 1.0, 0.14],
  [0.0, 0.01, 0.08, 1.0],
];

function makeSyntheticFortessaControls(): CompControlTube[] {
  const rand = rng(42);
  const autoFl = [120, 95, 80, 70];
  return FLUORS.map((fluor, i) => {
    const nEvents = 600;
    const channels: Record<string, number[]> = Object.fromEntries(FLUORS.map((f) => [f, []]));
    const positiveMask: boolean[] = [];
    const negativeMask: boolean[] = [];
    for (let e = 0; e < nEvents; e++) {
      const isPos = e >= 300;
      positiveMask.push(isPos);
      negativeMask.push(!isPos);
      const signal = isPos ? 15000 + normal(rand) * 600 : 0;
      for (let j = 0; j < FLUORS.length; j++) {
        const val = autoFl[j]! + signal * TRUE_S[i]![j]! + normal(rand) * 25;
        channels[FLUORS[j]!]!.push(val);
      }
    }
    return { fluorochrome: fluor, channels, positiveMask, negativeMask };
  });
}

check("4-color Fortessa dataset recovers S_true within <0.5% (median & ols)", () => {
  const controls = makeSyntheticFortessaControls();
  for (const method of ["median", "ols"] as const) {
    const res = computeSpilloverFromControls(controls, {
      fluorochromes: FLUORS,
      method,
    });
    ok(!("error" in res), `${method} failed: ${"error" in res ? res.error : ""}`);
    for (let i = 0; i < FLUORS.length; i++) {
      for (let j = 0; j < FLUORS.length; j++) {
        const err = Math.abs(res.spillover.matrix[i]![j]! - TRUE_S[i]![j]!);
        ok(
          err < 0.005,
          `${method} S[${i}][${j}] error ${err.toFixed(5)} >= 0.005 (got ${res.spillover.matrix[i]![j]}, want ${TRUE_S[i]![j]})`,
        );
      }
    }
    // Verify unmixing single-stain FITC positive event recovers ~0 on secondary detectors.
    const row = [120, 95, 80, 70].map((_af, j) => 15000 * TRUE_S[0]![j]!);
    const unmixed = FLUORS.map((_, j) =>
      row.reduce((sum, v, k) => sum + v * res.inverse[k]![j]!, 0),
    );
    ok(Math.abs(unmixed[0]! - 15000) < 100);
    ok(Math.abs(unmixed[1]!) < 50);
    ok(Math.abs(unmixed[2]!) < 50);
    ok(Math.abs(unmixed[3]!) < 50);
  }
});

check("computeSpilloverFromControls refuses missing tube or zero-separation signal", () => {
  const controls = makeSyntheticFortessaControls();
  ok("error" in computeSpilloverFromControls(controls.slice(0, 3), { fluorochromes: FLUORS }));
  const flat: CompControlTube[] = [
    {
      fluorochrome: "A",
      channels: { A: [10, 10, 10, 10], B: [5, 5, 5, 5] },
      positiveMask: [true, true, false, false],
      negativeMask: [false, false, true, true],
    },
    {
      fluorochrome: "B",
      channels: { A: [5, 5, 5, 5], B: [10, 10, 100, 100] },
      positiveMask: [false, false, true, true],
      negativeMask: [true, true, false, false],
    },
  ];
  ok("error" in computeSpilloverFromControls(flat, { fluorochromes: ["A", "B"] }));
});

check("buildBatchGateSummaryTable builds Prism-ready %Total, %Parent, and MFI columns for 12 tubes", () => {
  const groups = ["Vehicle", "Low", "High"];
  const samples: BatchGateSample[] = Array.from({ length: 12 }, (_, i) => ({
    sampleName: `Tube_${i + 1}`,
    group: groups[Math.floor(i / 4)]!,
    totalEvents: 10000,
    populations: [
      { name: "CD3+", count: 4000 },
      { name: "CD8+", parentName: "CD3+", count: 1000 + i * 50, mfi: { APC: 500 + i * 10 } },
    ],
  }));
  const res = buildBatchGateSummaryTable(samples);
  strictEqual(res.warnings.length, 0);
  strictEqual(res.table.rows.length, 12);
  ok(res.table.columns.includes("Group"));
  ok(res.table.columns.includes("CD8+ %Parent"));
  ok(res.table.columns.includes("CD8+ MFI (APC)"));
  // Tube 1: CD8+ is 1000 / 4000 = 25% of CD3+ and 10% of total.
  const pctParentIdx = res.table.columns.indexOf("CD8+ %Parent");
  const pctTotalIdx = res.table.columns.indexOf("CD8+ %Total");
  strictEqual(res.table.rows[0]![pctParentIdx], "25");
  strictEqual(res.table.rows[0]![pctTotalIdx], "10");
});

console.log(`\n${passed}/${passed} checks passed.`);
