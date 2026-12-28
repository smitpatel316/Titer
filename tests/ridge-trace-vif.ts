import assert from "node:assert/strict";
import { computeRidgeVif, parseMatrixText } from "../src/stats/multiple/ridge-trace-vif";
let passed = 0;
// Orthogonal predictors => VIF exactly 1, condition number 1.
const ortho = computeRidgeVif(
  [[1,1],[1,-1],[-1,1],[-1,-1],[1,1],[1,-1],[-1,1],[-1,-1]],
  [3, 1, -1, -3, 3, 1, -1, -3]);
assert.equal(ortho.ok, true);
if (ortho.ok) {
  assert.ok(Math.abs(ortho.vif[0] - 1) < 1e-9 && Math.abs(ortho.vif[1] - 1) < 1e-9);
  assert.ok(Math.abs(ortho.conditionNumber - 1) < 1e-9);
}
passed++;
// Near-collinear pair => large VIF; ridge shrinks |beta| with lambda.
const rows = Array.from({ length: 12 }, (_, i) => [i + 1, (i + 1) * 1.01 + (i % 3) * 0.05, (i * 7) % 5]);
const y = rows.map((r) => 2 * r[0] + r[2]);
const col = computeRidgeVif(rows, y);
assert.equal(col.ok, true);
if (col.ok) {
  assert.ok(col.maxVif > 10, `maxVif ${col.maxVif}`);
  const norms = col.trace.map((t) => t.betaNorm);
  assert.ok(norms[norms.length - 1] < norms[0]);
}
passed++;
assert.equal(computeRidgeVif([[1, 2], [2, 4]], [1, 2]).ok, false);
assert.equal(computeRidgeVif(rows, [1, 2]).ok, false);
assert.equal(parseMatrixText("1, x").ok, false);
assert.equal(parseMatrixText("1, 2\n3").ok, false);
passed++;
console.log(`ridge-trace-vif: ${passed}/3 checks passed`);
