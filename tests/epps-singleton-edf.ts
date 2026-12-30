import assert from "node:assert/strict";
import { computeEppsSingletonEdf, parseEsGroupsText } from "../src/stats/column/epps-singleton-edf";

const p = parseEsGroupsText("1 2 3 4 5 6 7 8\n10 11 12 13 14 15 16 17");
assert.ok(p.ok);
const r = computeEppsSingletonEdf(p);
assert.ok(r.ok && r.w2 > 50 && r.pValue < 1e-6);

const same = computeEppsSingletonEdf({
  x: [1, 3, 5, 7, 9, 11, 13, 15],
  y: [1.2, 2.8, 5.1, 6.9, 9.2, 10.8, 13.1, 14.9],
});
assert.ok(same.ok && same.pValue > 0.5);

assert.ok(!parseEsGroupsText("1 2 3 4\n5 6 7 8").ok);
assert.ok(!parseEsGroupsText("NaN 2 3 4 5\n6 7 8 9 10").ok);
console.log("1/1 epps-singleton-edf tests passed.");
