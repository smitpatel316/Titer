import assert from "node:assert/strict";
import {
  analyzeNucleicAcidUv,
  computeBeerLambert,
  convertCentrifuge,
} from "../src/lib/bench-biophysics";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("centrifuge RCF <-> RPM round-trips exactly and scales k-factor run time", () => {
  const fwd = convertCentrifuge({ radiusCm: 8.5, rpm: 10000, kFactorFrom: 100, kFactorTo: 200, timeMin: 30 });
  assert.ok(!("error" in fwd));
  assert.ok(Math.abs(fwd.rcf - 9503) < 0.5);
  assert.equal(fwd.scaledTimeMin, 60);

  const rev = convertCentrifuge({ radiusCm: 8.5, rcf: fwd.rcf });
  assert.ok(!("error" in rev));
  assert.ok(Math.abs(rev.rpm - 10000) < 1e-6);
});

check("NanoDrop A260 computes concentration, yield, and flags protein/salt contamination", () => {
  const pure = analyzeNucleicAcidUv({ kind: "dsdna", a260: 1.0, a280: 0.54, a230: 0.48, elutionVolUl: 50 });
  assert.ok(!("error" in pure));
  assert.equal(pure.concNgUl, 50);
  assert.equal(pure.totalYieldUg, 2.5);
  assert.equal(pure.purityGrade, "pure");

  const dirty = analyzeNucleicAcidUv({ kind: "rna", a260: 1.0, a280: 0.7, a230: 0.8 });
  assert.ok(!("error" in dirty));
  assert.equal(dirty.purityGrade, "warning");
  assert.equal(dirty.warnings.length, 2);
});

check("Beer-Lambert computes µM and mg/mL accurately and refuses invalid inputs", () => {
  const bl = computeBeerLambert({ absorbance: 0.75, extinctionCoeffM: 43824, mwDa: 66430 });
  assert.ok(!("error" in bl));
  const expectedM = 0.75 / 43824;
  assert.ok(Math.abs(bl.concUm - expectedM * 1e6) < 1e-6);
  assert.ok(Math.abs((bl.concMgMl ?? 0) - expectedM * 66430) < 1e-6);

  assert.ok("error" in convertCentrifuge({ radiusCm: 0, rpm: 1000 }));
  assert.ok("error" in analyzeNucleicAcidUv({ kind: "dsdna", a260: -1 }));
  assert.ok("error" in computeBeerLambert({ absorbance: 0.5, extinctionCoeffM: 0 }));
});


check("sweep178 C2: missing or implausibly high ratios never grade pure", () => {
  const missing = analyzeNucleicAcidUv({ kind: "dsdna", a260: 1, a280: 0, a230: 0 });
  assert.ok(!("error" in missing));
  assert.equal(missing.concNgUl, 50);
  assert.equal(missing.purityGrade, "warning");
  assert.equal(missing.warnings.length, 2);
  const high = analyzeNucleicAcidUv({ kind: "dsdna", a260: 1, a280: 0.33, a230: 0.1 });
  assert.ok(!("error" in high));
  // Ratios 3.03 (>2.1) and 10 (>2.4).
  assert.equal(high.purityGrade, "warning");
  assert.equal(high.warnings.length, 2);
});

check("sweep178 C5/C6/C7: k-factor, overflow, and dilution guards", () => {
  assert.ok("error" in convertCentrifuge({ radiusCm: 8.5, rpm: 1000, kFactorFrom: Infinity, kFactorTo: 200, timeMin: 30 }));
  assert.ok("error" in convertCentrifuge({ radiusCm: 8.5, rpm: 1000, kFactorFrom: 100, timeMin: 30 }));
  assert.ok("error" in convertCentrifuge({ radiusCm: 8.5, rpm: 1000, rcf: 9503 }));
  assert.ok("error" in convertCentrifuge({ radiusCm: 8.5, rpm: 1e200 }));
  assert.ok("error" in analyzeNucleicAcidUv({ kind: "dsdna", a260: 1e308, a280: 0.54, a230: 0.48 }));
  assert.ok("error" in analyzeNucleicAcidUv({ kind: "dsdna", a260: 1, dilutionFactor: 0.5 }));
  assert.ok("error" in computeBeerLambert({ absorbance: 0.75, extinctionCoeffM: 43824, dilutionFactor: 0.5 }));
  assert.ok("error" in computeBeerLambert({ absorbance: 1e308, extinctionCoeffM: 1e-308 }));
});

console.log(`\n${passed}/5 checks passed.`);
