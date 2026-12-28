/// <reference types="node" />
import assert from "node:assert/strict";
import { computeInjectableDoseVol, computeRossMintonVisc, computeSyringeGlideForce } from "../src/lib/biologics-formulation-visc-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Syringe glide force, Ross-Minton viscosity & injectable dose volume", () => {
  const sg = computeSyringeGlideForce({ needleGauge: "27G", viscosityCp: 10, volumeMl: 1, injectionTimeS: 10 });
  assert.ok(sg.ok && sg.fTotalN > 2.5 && sg.deltaPKpa > 0);

  const rm = computeRossMintonVisc({ eta0Cp: 1, intrinsicViscMlMg: 0.0065, crowdingRatioKv: 0.45, concMgMl: 150, targetMaxCp: 20 });
  assert.ok(rm.ok && rm.etaCp > 1, !rm.ok ? rm.error : `eta=${rm.etaCp}`);
  // Confirm maxInjectableConcMgMl inverts eta(c) == targetMaxCp
  const rmCheck = computeRossMintonVisc({ eta0Cp: 1, intrinsicViscMlMg: 0.0065, crowdingRatioKv: 0.45, concMgMl: rm.maxInjectableConcMgMl, targetMaxCp: 20 });
  assert.ok(rmCheck.ok && Math.abs(rmCheck.etaCp - 20) < 1e-6);

  const dv = computeInjectableDoseVol({ doseMg: 300, stockConcMgMl: 100, maxSiteVolMl: 2, deadVolMl: 0.15 });
  assert.ok(dv.ok && dv.netDoseVolMl === 3 && dv.injectionSites === 2 && Math.abs(dv.totalDrawVolMl - 3.3) < 1e-12);
});

console.log(`\n${passed}/${passed} checks passed.`);
