import assert from "node:assert/strict";
import { computeFowlkesMallows, parseClusterMatrixText } from "../src/stats/column/fowlkes-mallows-index";

const perfect = computeFowlkesMallows({ counts: [[20, 0, 0], [0, 15, 0], [0, 0, 25]] });
assert.equal(perfect.ok, true);
if (perfect.ok) {
  assert.ok(Math.abs(perfect.fowlkesMallows - 1) < 1e-12);
  assert.ok(Math.abs(perfect.adjustedRandIndex - 1) < 1e-12);
  assert.ok(Math.abs(perfect.randIndex - 1) < 1e-12);
  assert.equal(perfect.totalN, 60);
  assert.equal(perfect.tableData.columns.length, 3);
}

const mixed = computeFowlkesMallows({ counts: [[10, 2], [3, 15]] });
assert.equal(mixed.ok, true);
if (mixed.ok) {
  assert.ok(mixed.fowlkesMallows > 0.65 && mixed.fowlkesMallows < 0.85);
  assert.ok(mixed.adjustedRandIndex > 0.35 && mixed.adjustedRandIndex < 0.65);
}

assert.equal(computeFowlkesMallows({ counts: [[1, 0], [0, 1]] }).ok, false);
assert.equal(parseClusterMatrixText("10, -2\n3, 4").ok, false);
console.log("ok   fowlkes-mallows-index tests passed");
