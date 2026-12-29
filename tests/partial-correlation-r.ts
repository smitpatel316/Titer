import assert from "node:assert/strict";
import { computePartialCorrelationFromR, parsePartialCorrText } from "../src/stats/xy/partial-correlation";
const r = computePartialCorrelationFromR({ rxy: 0.5, rxz: 0, ryz: 0, n: 103 });
assert.ok(r.ok && r.partialR === 0.5 && r.ciLo > 0.3 && r.ciLo < 0.36 && r.ciHi > 0.6 && r.ciHi < 0.66);
const p = parsePartialCorrText("rxy,rxz,ryz,n\n0.5,0,0,103");
assert.ok(p.ok && p.n === 103);
assert.ok(!parsePartialCorrText("NaN,0,0,103").ok);
assert.ok(!computePartialCorrelationFromR({ rxy: 0.9, rxz: 0.9, ryz: -0.9, n: 50 }).ok);
console.log("1/1 partial-correlation-r tests passed.");
