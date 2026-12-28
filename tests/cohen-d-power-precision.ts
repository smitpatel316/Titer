/// <reference types="node" />
import assert from "node:assert/strict";
import { computePrecisionMeanN, computePrecisionPropN, computeTypeSMError } from "../src/stats/column/cohen-d-power-precision";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("CI-width sample size for mean and Wilson proportion", () => {
  const m = computePrecisionMeanN({ sd: 10, halfWidth: 3 });
  assert.ok(m.ok && m.achievedHalfWidth <= 3 && m.nPerArm >= 40 && m.nPerArm <= 50);
  const pr = computePrecisionPropN({ expectedP: 0.5, halfWidth: 0.05 });
  assert.ok(pr.ok && pr.achievedHalfWidth <= 0.05 && pr.n >= 370 && pr.n <= 400);
});
c("Gelman-Carlin Type S and Type M exaggeration on underpowered effect", () => {
  const t = computeTypeSMError({ trueEffect: 0.1, se: 0.2 });
  assert.ok(t.ok && t.power < 0.1 && t.typeSError > 0.08 && t.typeSError < 0.10 && t.typeMExaggeration > 3.5);
  assert.ok(!computeTypeSMError({ trueEffect: 0, se: 0.2 }).ok);
});
console.log(`\n${p}/${p} checks passed.`);
