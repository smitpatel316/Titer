import assert from "node:assert/strict";
import { computeDagostinoPearson, parseValuesText } from "../src/stats/column/dagostino-pearson-omnibus";
const sym = computeDagostinoPearson({ values: [-2,-1.5,-1,-0.5,-0.25,0,0.25,0.5,1,1.5,2,-1.8,-0.8,0.8,1.8,-0.3,0.3,-1.2,1.2,0.1] });
assert.ok(sym.ok && sym.p > 0.05 && sym.k2 >= 0);
const skew = computeDagostinoPearson({ values: Array.from({length:30},(_,i)=>Math.exp(i/8)) });
assert.ok(skew.ok && skew.p < 0.05 && skew.skewness > 1);
assert.ok(!parseValuesText("0.1 NaN 0.3").ok);
assert.ok(!computeDagostinoPearson({ values: Array(25).fill(1) }).ok);
console.log("1/1 dagostino-pearson-omnibus tests passed.");
