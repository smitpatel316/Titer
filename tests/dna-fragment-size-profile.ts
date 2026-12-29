import assert from "node:assert/strict";
import { computeFragmentProfile, parseFragmentText } from "../src/stats/column/dna-fragment-size-profile";
const r = computeFragmentProfile({ bins: [{sizeBp:200,mass:10},{sizeBp:500,mass:30},{sizeBp:1500,mass:60}] });
assert.ok(r.ok && Math.abs(r.weightedMeanBp - 1070) < 1e-9 && r.weightedMedianBp === 1500 && Math.abs(r.pctAtOrAbove - 60) < 1e-9);
const p = parseFragmentText("size,mass\n200,10\n1500,60");
assert.ok(p.ok && p.bins.length === 2);
assert.ok(!parseFragmentText("NaN,10\n1500,60").ok);
assert.ok(!computeFragmentProfile({ bins: [{sizeBp:200,mass:0},{sizeBp:500,mass:0}] }).ok);
console.log("1/1 dna-fragment-size-profile tests passed.");
