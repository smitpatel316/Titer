/// <reference types="node" />
// Roadmap S2-7 unit tests: Livak ΔΔCt, Pfaffl efficiency correction, QC flags, TableData.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { computeQpcrDdct, type QpcrSampleInput } from "../src/lib/qpcr-ddct";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const close = (a: number, b: number, tol: number, label: string) => {
  ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b}`);
};

const SAMPLES: QpcrSampleInput[] = [
  { sample: "Ctrl1", group: "Control", targetCts: [25.0, 25.0], referenceCts: [20.0, 20.0] },
  { sample: "Drug1", group: "Treated", targetCts: [24.0, 24.0], referenceCts: [20.0, 20.0] },
];

check("Livak 2^-ΔΔCt gives exact 2.0 fold change for 1-cycle target drop", () => {
  const res = computeQpcrDdct(SAMPLES, { controlGroup: "Control", mode: "livak" });
  ok(!("error" in res));
  close(res.samples[0]!.deltaDeltaCt, 0, 1e-12, "ctrl ddCt");
  close(res.samples[0]!.foldChange, 1.0, 1e-12, "ctrl foldChange");
  close(res.samples[1]!.deltaDeltaCt, -1, 1e-12, "drug ddCt");
  close(res.samples[1]!.foldChange, 2.0, 1e-12, "drug foldChange");
  deepStrictEqual(res.table.columns, ["Title", "Control", "Treated"]);
});

check("Pfaffl applies target and reference efficiencies accurately", () => {
  const res = computeQpcrDdct(SAMPLES, {
    controlGroup: "Control",
    mode: "pfaffl",
    targetEfficiency: 1.9,
    referenceEfficiency: 2.0,
  });
  ok(!("error" in res));
  close(res.samples[1]!.foldChange, 1.9, 1e-12, "pfaffl foldChange");
});

check("flags high Ct > 35 and technical replicate SD > 0.5", () => {
  const res = computeQpcrDdct(
    [
      { sample: "Ctrl", group: "Control", targetCts: [22, 22], referenceCts: [18, 18] },
      { sample: "Noisy", group: "Treated", targetCts: [36, 37.2], referenceCts: [19, 19] },
    ],
    { controlGroup: "Control", maxCt: 35 },
  );
  ok(!("error" in res));
  strictEqual(res.samples[1]!.highCtFlag, true);
  strictEqual(res.samples[1]!.highTechSdFlag, true);
  ok(res.warnings.length >= 2);
});

console.log(`\n${checks}/${checks} checks passed.`);
