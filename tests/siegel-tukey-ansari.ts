/// <reference types="node" />
import assert from "node:assert/strict";
import { computeSiegelTukeyAnsari, parseTwoSampleListsText } from "../src/stats/column/siegel-tukey-ansari";

const p = parseTwoSampleListsText("A: 9.8, 10.0, 10.1, 10.2, 9.9, 10.0\nB: 7.5, 12.8, 8.2, 11.9, 6.9, 13.1");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeSiegelTukeyAnsari({ x: p.x, y: p.y });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.ansariP < 0.05 && r.siegelTukeyP < 0.05 && r.varianceRatioF < 0.1);
}
assert.equal(parseTwoSampleListsText("1,2,3\n4,5,6").ok, false);
console.log("1/1 siegel-tukey-ansari tests passed.");
