import assert from "node:assert/strict";
import {
  computeGmtCohort,
  computeNt50Interpolation,
  computeSerialDilutionPlan,
} from "../src/lib/immunology-elisa-titer";

// Check 1: GMT, GMFR, and seroconversion exact math
const gmt = computeGmtCohort({
  preTiters: [20, 40, 20, 80],
  postTiters: [80, 160, 40, 320],
  seroconvFold: 4,
});
assert.equal(gmt.ok, true);
assert.ok(Math.abs(gmt.gmtPre! - Math.pow(20 * 40 * 20 * 80, 0.25)) < 1e-9);
assert.ok(Math.abs(gmt.gmtPost - Math.pow(80 * 160 * 40 * 320, 0.25)) < 1e-9);
assert.ok(Math.abs(gmt.seroconversionPct! - 75) < 1e-9);
assert.ok(gmt.ciLowPost < gmt.gmtPost && gmt.gmtPost < gmt.ciHighPost);

// Check 2: Exact log10-linear NT50 interpolation
const nt = computeNt50Interpolation([
  { dilution: 10, neutralizationPct: 95 },
  { dilution: 100, neutralizationPct: 75 },
  { dilution: 1000, neutralizationPct: 25 },
  { dilution: 10000, neutralizationPct: 5 },
]);
assert.equal(nt.ok, true);
assert.ok(
  Math.abs(nt.nt50 - Math.sqrt(100 * 1000)) < 1e-6,
  `expected 316.2278, got ${nt.nt50}`,
);

// Check 3: Serial dilution conservation & guards
const dil = computeSerialDilutionPlan({
  startDilution: 20,
  foldFactor: 3,
  steps: 6,
  finalVolumeUl: 100,
});
assert.equal(dil.ok, true);
assert.ok(Math.abs(dil.transferUl - 50) < 1e-9);
assert.ok(Math.abs(dil.initialWell1Ul - 150) < 1e-9);
assert.equal(dil.steps[5].dilution, 20 * 243);

assert.equal(computeGmtCohort({ preTiters: [10], postTiters: [100, 200] }).ok, false);
assert.equal(
  computeNt50Interpolation([
    { dilution: 10, neutralizationPct: 90 },
    { dilution: 100, neutralizationPct: 80 },
    { dilution: 1000, neutralizationPct: 60 },
  ]).ok,
  false,
);
assert.equal(
  computeSerialDilutionPlan({ startDilution: 10, foldFactor: 1, steps: 5, finalVolumeUl: 100 }).ok,
  false,
);

console.log("immunology-elisa-titer: 3/3 checks passed");
