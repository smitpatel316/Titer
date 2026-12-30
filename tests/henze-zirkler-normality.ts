import assert from "node:assert/strict";
import { computeHenzeZirklerNormality, parseHenzeZirklerText } from "../src/stats/column/henze-zirkler-normality";

const p = parseHenzeZirklerText("1.2 2.1\n1.5 2.4\n1.8 2.9\n2.1 3.0\n2.4 3.5\n1.9 2.7\n2.6 3.8\n1.4 2.0");
assert.equal(p.ok, true);
const r = computeHenzeZirklerNormality(p);
assert.equal(r.ok, true);
assert.equal(r.p, 2);
assert.ok(r.hzStat >= 0 && Number.isFinite(r.pValue));

// Singular collinear columns fail loudly.
assert.equal(computeHenzeZirklerNormality({ matrix: [
  [1, 2], [2, 4], [3, 6], [4, 8], [5, 10], [6, 12],
] }).ok, false);
assert.equal(parseHenzeZirklerText("1 2\n3 4").ok, false);
console.log("ok   henze-zirkler-normality tests passed");
