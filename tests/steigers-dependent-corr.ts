/// <reference types="node" />
import assert from "node:assert/strict";
import { computeNonoverlappingSteiger, computeOverlappingWilliams } from "../src/stats/column/steigers-dependent-corr";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Overlapping Williams/Steiger detects strong difference and rejects non-PD matrix", () => {
  const r = computeOverlappingWilliams({ rjk: 0.7, rjh: 0.45, rkh: 0.5, n: 100 });
  assert.ok(r.ok && r.williamsT > 2 && r.pValue < 0.01 && r.steigerP < 0.01);
  assert.equal(computeOverlappingWilliams({ rjk: 0.9, rjh: 0.9, rkh: -0.9, n: 50 }).ok, false);
});

check("Non-overlapping Steiger Z runs cleanly and validates r bounds", () => {
  const r = computeNonoverlappingSteiger({ rjk: 0.7, rhm: 0.4, rjh: 0.5, rjm: 0.3, rkh: 0.35, rkm: 0.4, n: 100 });
  assert.ok(r.ok && Math.abs(r.diffR - 0.3) < 1e-12 && r.zScore > 2 && r.pValue < 0.05);
  assert.equal(computeNonoverlappingSteiger({ rjk: 1, rhm: 0.4, rjh: 0.5, rjm: 0.3, rkh: 0.35, rkm: 0.4, n: 100 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
