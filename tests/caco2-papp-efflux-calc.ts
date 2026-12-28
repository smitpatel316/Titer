/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeCaco2Papp,
  computeTeerIntegrity,
  computeTranswellRecovery,
} from "../src/lib/caco2-papp-efflux-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Caco-2 Papp AB/BA and P-gp efflux ratio", () => {
  const res = computeCaco2Papp({
    receiverVolMl: 0.6,
    areaCm2: 0.33,
    c0DonorUm: 10,
    slopeAbUmPerMin: 0.015,
    slopeBaUmPerMin: 0.045,
  });
  assert.ok(res.ok);
  const expectedAb = ((0.6 * (0.015 / 60)) / (0.33 * 10)) * 1e6;
  assert.ok(Math.abs(res.pappAbE6CmS - expectedAb) < 1e-6);
  assert.ok(Math.abs(res.effluxRatio - 3.0) < 1e-9);
  assert.equal(res.permeabilityClass, "High");
  assert.equal(res.pgpFlag, "Possible P-gp/BCRP Substrate");
});

check("Transwell mass-balance recovery classification", () => {
  const pass = computeTranswellRecovery({
    cDonor0Um: 10,
    cDonorFinalUm: 8.2,
    vDonorMl: 0.2,
    cReceiverFinalUm: 0.45,
    vReceiverMl: 0.6,
  });
  assert.ok(pass.ok);
  assert.ok(Math.abs(pass.recoveryPct - 95.5) < 1e-6);
  assert.equal(pass.verdict, "Pass");

  const fail = computeTranswellRecovery({
    cDonor0Um: 10,
    cDonorFinalUm: 4.0,
    vDonorMl: 0.2,
    cReceiverFinalUm: 0.1,
    vReceiverMl: 0.6,
  });
  assert.ok(fail.ok);
  assert.equal(fail.verdict, "Fail");
});

check("TEER integrity calculation and validation guards", () => {
  const intact = computeTeerIntegrity({ rTotalOhm: 1500, rBlankOhm: 120, areaCm2: 0.33 });
  assert.ok(intact.ok);
  assert.ok(Math.abs(intact.teerOhmCm2 - 455.4) < 1e-6);
  assert.equal(intact.verdict, "Intact");

  const badTeer = computeTeerIntegrity({ rTotalOhm: 100, rBlankOhm: 120, areaCm2: 0.33 });
  assert.ok(!badTeer.ok);

  const badArea = computeCaco2Papp({
    receiverVolMl: 0.6,
    areaCm2: 0,
    c0DonorUm: 10,
    slopeAbUmPerMin: 0.015,
    slopeBaUmPerMin: 0.045,
  });
  assert.ok(!badArea.ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
