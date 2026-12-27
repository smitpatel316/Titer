import assert from "node:assert/strict";
import {
  computeCrtBinary,
  computeCrtContinuous,
  computeSteppedWedgeDeff,
  parseStrictFinite,
} from "../src/stats/column/cluster-trial-power";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("continuous CRT gives DEFF=1 at ICC=0 and inflates with CV", () => {
  const r0 = computeCrtContinuous({ effectSizeD: 0.5, clusterSizeM: 25, icc: 0 });
  assert.ok(r0.ok);
  assert.equal(r0.deff, 1);

  const r1 = computeCrtContinuous({ effectSizeD: 0.5, clusterSizeM: 25, icc: 0.05, cv: 0 });
  const r2 = computeCrtContinuous({ effectSizeD: 0.5, clusterSizeM: 25, icc: 0.05, cv: 0.5 });
  assert.ok(r1.ok && r2.ok);
  assert.ok(Math.abs(r1.deff - 2.2) < 1e-12);
  assert.ok(r2.deff > r1.deff);
  assert.ok(r2.clustersPerArm >= r1.clustersPerArm);
});

check("binary CRT and Woertman stepped-wedge exact identities hold", () => {
  const bin = computeCrtBinary({ p1: 0.3, p2: 0.45, clusterSizeM: 25, icc: 0.05 });
  assert.ok(bin.ok);
  assert.ok(Math.abs(bin.deff - 2.2) < 1e-12);
  assert.ok(bin.clustersPerArm > 10);

  const sw2 = computeSteppedWedgeDeff({ stepsK: 2, subjectsPerStepM: 10, icc: 0 });
  const sw4 = computeSteppedWedgeDeff({ stepsK: 4, subjectsPerStepM: 10, icc: 0 });
  assert.ok(sw2.ok && sw4.ok);
  assert.ok(Math.abs(sw2.deffSw - 1.0) < 1e-12);
  assert.ok(Math.abs(sw4.deffSw - 0.4) < 1e-12);
});

check("rejects invalid parameters and empty strings", () => {
  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeCrtContinuous({ effectSizeD: 0, clusterSizeM: 10, icc: 0.05 }).ok, false);
  assert.equal(computeCrtBinary({ p1: 0.4, p2: 0.4, clusterSizeM: 10, icc: 0.05 }).ok, false);
  assert.equal(computeSteppedWedgeDeff({ stepsK: 1, subjectsPerStepM: 10, icc: 0.05 }).ok, false);
});

console.log(`cluster-trial-power: ${passed} passed`);
