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


check("sweep-176 B7/B9: dropped Ct replicates warn; small fold survives table export", () => {
  const dropped = computeQpcrDdct(
    [
      { sample: "Ctrl", group: "Control", targetCts: [20, 20], referenceCts: [20, 20] },
      { sample: "Drug", group: "Treated", targetCts: [21, 0], referenceCts: [20, null] },
    ],
    { controlGroup: "Control" },
  );
  ok(!("error" in dropped));
  if ("error" in dropped) return;
  close(dropped.samples[1]!.targetMeanCt, 21, 1e-12, "mean over kept replicates");
  ok(dropped.warnings.some((w) => w.includes("dropped 1") && w.includes("target")));
  ok(dropped.warnings.some((w) => w.includes("dropped 1") && w.includes("reference")));

  const tiny = computeQpcrDdct(
    [
      { sample: "Ctrl", group: "Control", targetCts: [20], referenceCts: [20] },
      { sample: "Drug", group: "Treated", targetCts: [41], referenceCts: [20] },
    ],
    { controlGroup: "Control" },
  );
  ok(!("error" in tiny));
  if ("error" in tiny) return;
  close(tiny.samples[1]!.foldChange, 2 ** -21, 1e-15, "tiny fold");
  const cell = tiny.table.rows[0]![2];
  ok(cell !== null && Number.parseFloat(cell) > 0, `table cell=${cell} must not zero out`);
});

console.log(`\n${checks}/${checks} checks passed.`);
