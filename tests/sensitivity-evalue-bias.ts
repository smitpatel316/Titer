/// <reference types="node" />
import assert from "node:assert/strict";
import { computeRrEvalue, computeSmdHrEvalue } from "../src/stats/column/sensitivity-evalue-bias";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("VanderWeele-Ding E-value exact formula, CI crossing null, bias factor & SMD/HR", () => {
  const r = computeRrEvalue({ rr: 2.0, ciLimit: 0.9, rrUd: 2, rrEu: 2 });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.eValuePoint - (2 + Math.sqrt(2))) < 1e-12);
  assert.equal(r.eValueCi, 1);
  assert.ok(r.biasFactor !== null && Math.abs(r.biasFactor - 4 / 3) < 1e-12);

  const smd = computeSmdHrEvalue({ source: "smd", value: 0.5 });
  assert.ok(smd.ok && smd.eValue > 2);
  assert.equal(computeSmdHrEvalue({ source: "bogus", value: 1 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
