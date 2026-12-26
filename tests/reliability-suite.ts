import assert from "node:assert/strict";
import {
  computeCronbachAlpha,
  computeFleissKappa,
} from "../src/stats/column/reliability-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Cronbach's alpha yields high reliability with Feldt CI and item-deletion stats", () => {
  const mat = [
    [5, 5, 4, 5],
    [4, 4, 4, 5],
    [2, 2, 1, 2],
    [3, 3, 2, 3],
    [5, 4, 5, 5],
    [1, 2, 1, 1],
  ];
  const res = computeCronbachAlpha(mat);
  assert.ok(!("error" in res));
  assert.ok(res.rawAlpha > 0.95, `expected high alpha, got ${res.rawAlpha}`);
  assert.ok(res.ciLow < res.rawAlpha && res.ciHigh > res.rawAlpha);
  assert.equal(res.items.length, 4);
  assert.ok(res.items[0]!.alphaIfDeleted !== null);
});

check("Fleiss' kappa gives 1.0 for perfect agreement and classifies Landis-Koch tier", () => {
  const perfect = [
    [4, 0, 0],
    [0, 4, 0],
    [0, 0, 4],
    [4, 0, 0],
  ];
  const kp = computeFleissKappa(perfect);
  assert.ok(!("error" in kp));
  assert.ok(Math.abs(kp.kappa - 1) < 1e-9);
  assert.equal(kp.tier, "Almost Perfect");

  const partial = [
    [4, 0, 0],
    [0, 4, 0],
    [0, 0, 4],
    [3, 1, 0],
    [0, 3, 1],
    [4, 0, 0],
  ];
  const pk = computeFleissKappa(partial);
  assert.ok(!("error" in pk));
  assert.ok(pk.kappa > 0.6 && pk.kappa < 1);
  assert.ok(pk.pValue < 0.01);
});

check("refuses ragged matrices, constant rater mismatches, and zero-variance scores", () => {
  assert.ok("error" in computeCronbachAlpha([[1, 1], [1, 1], [1, 1]]));
  assert.ok("error" in computeCronbachAlpha([[1, 2], [3]]));
  assert.ok("error" in computeFleissKappa([[3, 1], [2, 1]]));
});

console.log(`\n${passed}/3 checks passed.`);
