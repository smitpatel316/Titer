import assert from "node:assert/strict";
import { computeBowmanShentonNormality, parseBowmanShentonText } from "../src/stats/column/bowman-shenton-normality";

const p = parseBowmanShentonText("1.2 1.8 2.1 2.0 2.3 1.9 2.2 2.4 1.7 2.5");
assert.equal(p.ok, true);
const r = computeBowmanShentonNormality(p);
assert.equal(r.ok, true);
assert.equal(r.normal, true);
assert.ok(r.pValue > 0.2);

// Strongly skewed sample rejects normality.
const skew = computeBowmanShentonNormality({ values: [1, 1, 1, 1, 1, 1, 1, 2, 3, 40] });
assert.equal(skew.ok, true);
assert.equal(skew.normal, false);
assert.ok(skew.pValue < 0.01);

// Constant or short inputs fail loudly.
assert.equal(computeBowmanShentonNormality({ values: [5, 5, 5, 5, 5, 5, 5, 5] }).ok, false);
assert.equal(parseBowmanShentonText("1 2 3").ok, false);
console.log("ok   bowman-shenton-normality tests passed");
