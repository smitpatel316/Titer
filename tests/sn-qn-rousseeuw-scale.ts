import assert from "node:assert/strict";
import { computeSnQnRousseeuwScale, parseRousseeuwSeriesText } from "../src/stats/column/sn-qn-rousseeuw-scale";

const p = parseRousseeuwSeriesText("10 11 10.5 9.8 10.2 10.1 10.4 9.9 100");
assert.ok(p.ok);
const r = computeSnQnRousseeuwScale(p);
assert.ok(r.ok && r.sd > 29 && r.sn < 1.5 && r.qn < 1.5 && r.madNorm < 1.5);
assert.ok(!parseRousseeuwSeriesText("1 2 3").ok);
assert.ok(!parseRousseeuwSeriesText("1 2 NaN 4").ok);
console.log("1/1 sn-qn-rousseeuw-scale tests passed.");
