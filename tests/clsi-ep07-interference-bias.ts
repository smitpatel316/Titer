import assert from "node:assert/strict";
import { computeClsiEp07InterferenceBias, parseEp07PairsText } from "../src/stats/xy/clsi-ep07-interference-bias";

const p = parseEp07PairsText("10.2 10.0\n10.3 10.1\n9.9 10.0\n10.1 10.0\n10.0 9.9");
assert.ok(p.ok && p.pairs.length === 5);
const r = computeClsiEp07InterferenceBias({ pairs: p.pairs, dMax: 0.5 });
assert.ok(r.ok && r.pointPass && r.ciPass && Math.abs(r.meanDiff - 0.1) < 1e-6);

const fail = computeClsiEp07InterferenceBias({ pairs: p.pairs, dMax: 0.05 });
assert.ok(fail.ok && !fail.pointPass && !fail.ciPass);
assert.ok(!parseEp07PairsText("NaN 10.0\n10.1 10.0\n10.0 9.9").ok);
assert.ok(!parseEp07PairsText("10.2 10.0\n10.3 10.1").ok);
console.log("1/1 clsi-ep07-interference-bias tests passed.");
