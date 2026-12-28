/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBlackLeffResponse, computeFunctionalKb, computeSchildRegression, parseSchildPairsText } from "../src/lib/radioligand-cheng-ki-calc";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("exact Schild pA2=9 slope=1 regression", () => {
  const pr = parseSchildPairsText("concM,doseRatio\n1e-9,2\n1e-8,11\n1e-7,101");
  assert.ok(pr.ok);
  const r = computeSchildRegression({ points: pr.points });
  assert.ok(r.ok && Math.abs(r.slope - 1) < 1e-9 && Math.abs(r.pA2 - 9) < 1e-9 && r.verdict === "Competitive");
});
c("Leff-Dougall functional Kb and Black-Leff response", () => {
  const kb = computeFunctionalKb({ ic50M: 1e-7, agonistConcM: 1e-8, ec50M: 1e-8, hillSlope: 1 });
  assert.ok(kb.ok && Math.abs(kb.kbLeffDougallM - 5e-8) < 1e-12);
  const bl = computeBlackLeffResponse({ emax: 100, kaM: 1e-7, tau: 10, agonistConcM: 1e-7 });
  assert.ok(bl.ok && Math.abs(bl.response - 1000 / 12) < 1e-9);
});
console.log(`\n${p}/${p} checks passed.`);
