/// <reference types="node" />
import assert from "node:assert/strict";
import { computeChemostatSteady, computeWashoutProductivity, computeYieldRqBalance } from "../src/lib/fermentation-chemostat-monod-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Monod chemostat steady-state, washout refusal, D_opt & RQ balance", () => {
  const ss = computeChemostatSteady({ muMaxPerH: 0.6, ksGL: 0.2, sInGL: 10, dilutionRatePerH: 0.3, yieldXS: 0.5 });
  assert.ok(ss.ok);
  assert.ok(Math.abs(ss.sEffluentGL - 0.2) < 1e-12);
  assert.ok(Math.abs(ss.xBiomassGL - 4.9) < 1e-12);
  assert.ok(Math.abs(ss.productivityGLH - 1.47) < 1e-12);
  assert.equal(computeChemostatSteady({ muMaxPerH: 0.6, ksGL: 0.2, sInGL: 10, dilutionRatePerH: 0.6, yieldXS: 0.5 }).ok, false);

  const opt = computeWashoutProductivity({ muMaxPerH: 0.6, ksGL: 0.2, sInGL: 10, yieldXS: 0.5 });
  assert.ok(opt.ok && opt.dOptPerH < opt.dCritPerH && opt.pMaxGLH >= ss.productivityGLH);

  const rq = computeYieldRqBalance({ ourMmolLh: 40, cerMmolLh: 48, biomassGL: 5, muPerH: 0.2, yTrue: 0.5, maintenanceMs: 0.02 });
  assert.ok(rq.ok && rq.rq === 1.2 && rq.regime === "Overflow / Fermentative (RQ>1.05)");
});

console.log(`\n${passed}/${passed} checks passed.`);
