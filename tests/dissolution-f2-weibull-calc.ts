/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBcsDoseNumber, computeFdaF1F2Similarity, computePeppasReleaseKinetics } from "../src/lib/dissolution-f2-weibull-calc";

const f = computeFdaF1F2Similarity({ refPct: [15, 35, 58, 76, 89], testPct: [18, 38, 56, 74, 88] });
assert.equal(f.ok, true);
if (f.ok) assert.ok(f.similar && f.f2Similarity > 75 && f.f1Difference < 10);
const pep = computePeppasReleaseKinetics({ times: [1, 2, 4, 8, 12], pctReleased: [18, 26, 38, 56, 70] });
assert.equal(pep.ok, true);
if (pep.ok) assert.ok(pep.exponentN > 0.45 && pep.exponentN < 0.89 && pep.r2Peppas > 0.99);
const bcs = computeBcsDoseNumber({ doseMg: 100, solubilityMgMl: 0.2, peff1e4CmS: 3.5 });
assert.equal(bcs.ok && bcs.bcsClass, "Class II");
assert.equal(computeBcsDoseNumber({ doseMg: -10, solubilityMgMl: 1, peff1e4CmS: 2 }).ok, false);
console.log("1/1 dissolution-f2-weibull-calc tests passed.");
