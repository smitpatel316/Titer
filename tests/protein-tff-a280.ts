import assert from "node:assert/strict";
import {
  computeDiafiltration,
  computeProteinA280,
  computeUltrafiltration,
  parseStrictFinite,
} from "../src/lib/protein-tff-a280";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("diafiltration computes exact clearance, buffer volume, and required diavolumes", () => {
  const d = computeDiafiltration({ v0Ml: 50, diavolumes: 5, sievingCoeff: 1, targetClearancePct: 99 });
  assert.ok(d.ok);
  assert.ok(Math.abs(d.clearancePct - (1 - Math.exp(-5)) * 100) < 1e-10);
  assert.equal(d.bufferVolMl, 250);
  assert.ok(d.requiredDiavolumes !== null && Math.abs(d.requiredDiavolumes - Math.log(100)) < 1e-10);
});

check("ultrafiltration computes exact VCF, yield, and final concentration", () => {
  const u = computeUltrafiltration({ v0Ml: 100, vfMl: 10, c0MgMl: 1, sievingCoeff: 0.05 });
  assert.ok(u.ok);
  assert.equal(u.vcf, 10);
  assert.ok(Math.abs(u.yieldPct - Math.pow(10, -0.05) * 100) < 1e-10);
  assert.ok(Math.abs(u.finalConcMgMl - Math.pow(10, 0.95)) < 1e-10);
});

check("protein A280 computes exact Pace extinction coefficient and rejects invalid inputs", () => {
  const p = computeProteinA280({ nTrp: 10, nTyr: 10, nCystine: 4, mwDa: 70400, a280: 1.0, pathlengthCm: 1.0 });
  assert.ok(p.ok);
  assert.equal(p.epsilonM, 70400);
  assert.ok(Math.abs(p.concMgMl - 1.0) < 1e-12);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeProteinA280({ nTrp: 0, nTyr: 0, nCystine: 0, mwDa: 10000, a280: 1, pathlengthCm: 1 }).ok, false);
  assert.equal(computeUltrafiltration({ v0Ml: 10, vfMl: 20, c0MgMl: 1, sievingCoeff: 0 }).ok, false);
  assert.equal(computeDiafiltration({ v0Ml: 50, diavolumes: 5, sievingCoeff: 1.2, targetClearancePct: 99 }).ok, false);
});

console.log(`protein-tff-a280: ${passed} passed`);
