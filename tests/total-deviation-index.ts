import assert from "node:assert/strict";
import { computeTotalDeviationIndex, parsePairedDeltaText } from "../src/stats/grouped/total-deviation-index";
const r = computeTotalDeviationIndex({ x: [10,20,30,40,50,60,70,80,90,100], y: [10.5,19,31.5,39.5,52,58,71,78.5,90,103], delta: 2 });
assert.ok(r.ok && Math.abs(r.bias - 0.3) < 1e-12 && r.tdi90 === 2 && r.tdi95 === 3 && r.coverage === 0.9);
assert.ok(r.ok && r.coverageLo < 0.9 && r.coverageHi > 0.9);
const p = parsePairedDeltaText("delta,2\n10,10.5\n20,19\n30,31.5\n40,39.5\n50,52");
assert.ok(p.ok && p.delta === 2 && p.x.length === 5);
assert.ok(!parsePairedDeltaText("10,NaN\n20,19\n30,31\n40,39\n50,52").ok);
console.log("1/1 total-deviation-index tests passed.");
