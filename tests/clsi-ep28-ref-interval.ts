import assert from "node:assert/strict";
import { computeClsiEp28RefInterval, parseRefSampleText } from "../src/stats/column/clsi-ep28-ref-interval";

const sample = "4.2, 4.5, 4.6, 4.8, 4.9, 5.0, 5.1, 5.1, 5.2, 5.3, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.0, 6.2, 6.8";
const p = parseRefSampleText(sample);
assert.ok(p.ok && p.values.length === 20);
const r = computeClsiEp28RefInterval({ values: p.values, refLow: 4.3, refHigh: 6.5 });
assert.ok(r.ok && r.outsideCount === 2 && r.verified && !r.outlierFlag && r.p2_5 < r.p97_5);

const out = computeClsiEp28RefInterval({ values: [1, 5, 5.1, 5.2, 5.3, 5.4], refLow: 4.5, refHigh: 6.0 });
assert.ok(out.ok && out.outlierFlag && out.reedLowRatio > 1 / 3);
assert.ok(!parseRefSampleText("bad, 5.0, 5.1, 5.2, 5.3").ok);
assert.ok(!computeClsiEp28RefInterval({ values: p.values, refLow: 7, refHigh: 5 }).ok);
console.log("1/1 clsi-ep28-ref-interval tests passed.");
