import assert from "node:assert/strict";
import {
  computeLinkageDisequilibrium,
  testHardyWeinberg,
  testSnpAssociation,
} from "../src/stats/contingency/hardy-weinberg-ld";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact HWE gives p=1.0 for 25/50/25 and p<1e-20 for extreme homozygote excess", () => {
  const eq = testHardyWeinberg({ nAA: 25, nAB: 50, nBB: 25 });
  assert.ok(!("error" in eq));
  assert.ok(Math.abs(eq.pExact - 1.0) < 1e-12);
  assert.ok(Math.abs(eq.chi2) < 1e-12);
  assert.ok(Math.abs(eq.inbreedingF) < 1e-12);
  assert.equal(eq.inEquilibrium, true);

  const def = testHardyWeinberg({ nAA: 50, nAB: 0, nBB: 50 });
  assert.ok(!("error" in def));
  assert.ok(def.pExact < 1e-20);
  assert.ok(Math.abs(def.inbreedingF - 1.0) < 1e-12);
  assert.equal(def.inEquilibrium, false);
});

check("linkage disequilibrium yields exact D=0.15, D'=0.6, r²=0.36, χ²=36", () => {
  const ld = computeLinkageDisequilibrium({ nAB: 40, nAb: 10, naB: 10, nab: 40 });
  assert.ok(!("error" in ld));
  assert.ok(Math.abs(ld.d - 0.15) < 1e-12);
  assert.ok(Math.abs(ld.dPrime - 0.6) < 1e-12);
  assert.ok(Math.abs(ld.rSquared - 0.36) < 1e-12);
  assert.ok(Math.abs(ld.chi2 - 36) < 1e-10);
});

check("SNP association computes additive trend and allelic OR=2.25; guards bad inputs", () => {
  const assoc = testSnpAssociation({ cases: [40, 40, 20], controls: [20, 40, 40] });
  assert.ok(!("error" in assoc));
  assert.ok(assoc.trendP < 0.005);
  assert.ok(assoc.allelicOr !== null && Math.abs(assoc.allelicOr - 2.25) < 1e-12);

  assert.ok("error" in testHardyWeinberg({ nAA: -1, nAB: 10, nBB: 10 }));
  assert.ok("error" in testHardyWeinberg({ nAA: 1.5, nAB: 10, nBB: 10 }));
});

console.log(`hardy-weinberg-ld: ${passed} passed`);
