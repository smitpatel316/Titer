/// <reference types="node" />
import assert from "node:assert/strict";
import { computeFurchgottKa, computePartialAgonistKp, computeReceptorReservePct } from "../src/lib/receptor-reserve-furchgott-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Furchgott K_A, spare receptor reserve % & partial agonist K_p", () => {
  const f = computeFurchgottKa({ slope: 2, intercept: 1e7 });
  assert.ok(f.ok && Math.abs(f.fractionRemainingQ - 0.5) < 1e-12 && Math.abs(f.kaM - 1e-7) < 1e-16 && Math.abs(f.pKa - 7) < 1e-12);
  const r = computeReceptorReservePct({ kaM: 9e-8, ec50M: 1e-8 });
  assert.ok(r.ok && Math.abs(r.occupancyAtEc50Pct - 10) < 1e-12 && Math.abs(r.receptorReservePct - 90) < 1e-12);
  const p = computePartialAgonistKp({ slope: 2, intercept: 2e7 });
  assert.ok(p.ok && Math.abs(p.kpM - 1e-7) < 1e-16);
  assert.equal(computeFurchgottKa({ slope: 0.5, intercept: 1e7 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
