/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeColumnBackpressure,
  computePurnellResolution,
  computeVanDeemter,
} from "../src/lib/hplc-van-deemter-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Van Deemter plate height, u_opt, and plates N", () => {
  const res = computeVanDeemter({ aUm: 2, bUmMmS: 4, cS: 1, linearVelMmS: 2, columnLengthMm: 150 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.uOptMmS - 2) < 1e-9);
  assert.ok(Math.abs(res.hUm - 6) < 1e-9);
  assert.ok(Math.abs(res.platesN - 25000) < 1e-9);
});

check("Purnell resolution and Kozeny-Carman backpressure", () => {
  const rs = computePurnellResolution({ platesN: 16000, selectivityAlpha: 1.1, retentionK2: 3 });
  assert.ok(rs.ok && rs.resolutionRs > 1.5);

  const bp = computeColumnBackpressure({ viscosityCp: 1, columnLengthMm: 150, linearVelMmS: 2, particleSizeUm: 3 });
  assert.ok(bp.ok && Math.abs(bp.pressureBar - 166.6667) < 0.01);

  assert.ok(!computePurnellResolution({ platesN: 1000, selectivityAlpha: 1.0, retentionK2: 2 }).ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
