import assert from "node:assert/strict";
import { analyzeViabilityAssay } from "../src/lib/viability-assay";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("computes exact viability %, cytotoxicity %, Z'-factor, and Excellent SSMD", () => {
  const res = analyzeViabilityAssay({
    blankControls: [100, 104, 96, 100],
    vehicleControls: [1000, 1020, 980, 1000],
    samples: [
      { name: "Drug 1uM", readings: [540, 560, 550] },
      { name: "Drug 10uM", readings: [190, 185, 195] },
    ],
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.samples[0]!.viabilityPct - 50) < 1e-9);
  assert.ok(Math.abs(res.samples[0]!.cytotoxicityPct - 50) < 1e-9);
  assert.ok(Math.abs(res.samples[1]!.viabilityPct - 10) < 1e-9);
  assert.ok(res.zPrime > 0.9);
  assert.equal(res.ssmdGrade, "Excellent");
  assert.equal(res.signalToBackground, 10);
  assert.equal(res.table.columns.length, 7);
});

check("refuses inverted dynamic range and insufficient controls loudly", () => {
  assert.ok(
    "error" in
      analyzeViabilityAssay({
        blankControls: [500, 510],
        vehicleControls: [100, 110],
        samples: [{ name: "S", readings: [200] }],
      }),
  );
  assert.ok(
    "error" in
      analyzeViabilityAssay({
        blankControls: [100],
        vehicleControls: [1000, 1010],
        samples: [{ name: "S", readings: [200] }],
      }),
  );
});

console.log(`\n${passed}/2 checks passed.`);
