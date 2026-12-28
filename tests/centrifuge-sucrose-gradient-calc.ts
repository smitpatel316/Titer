/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCsclDensityFromRi, computeKFactorRunTime, computeSucroseDensity } from "../src/lib/centrifuge-sucrose-gradient-calc";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("sucrose density, CsCl RI density, and k-factor scaling", () => {
  const s = computeSucroseDensity({ pctWw: 20 });
  assert.ok(s.ok && s.densityGMl > 1.07 && s.densityGMl < 1.09);
  const cs = computeCsclDensityFromRi({ refractiveIndex: 1.4 });
  assert.ok(cs.ok && Math.abs(cs.densityGMl - (10.8601 * 1.4 - 13.4974)) < 1e-9);
  const k = computeKFactorRunTime({ sourceK: 100, targetK: 200, sourceTimeMin: 60, svedbergS: 100 });
  assert.ok(k.ok && k.targetTimeMin === 120 && k.pelletTimeHr === 2);
  assert.ok(!computeSucroseDensity({ pctWw: 95 }).ok);
});
console.log(`\n${p}/${p} checks passed.`);
