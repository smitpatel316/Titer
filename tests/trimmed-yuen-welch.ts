/// <reference types="node" />
import assert from "node:assert/strict";
import { computeTrimmedYuenWelch, parseTwoSampleTrimmedText } from "../src/stats/column/trimmed-yuen-welch";

const p = parseTwoSampleTrimmedText("Ctrl: 10, 11, 12, 11, 10, 13, 11, 50\nTrt: 18, 19, 20, 21, 19, 20, 22, 18");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeTrimmedYuenWelch({ x: p.x, y: p.y, trim: 0.2 });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.diff < -6 && r.pValue < 0.001 && r.trimmedMeanX < 13);
}
assert.equal(computeTrimmedYuenWelch({ x: [1, 2, 3, 4, 5], y: [2, 3, 4, 5, 6], trim: 0.4 }).ok, false);
console.log("1/1 trimmed-yuen-welch tests passed.");
