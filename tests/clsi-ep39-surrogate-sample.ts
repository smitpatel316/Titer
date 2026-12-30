import assert from "node:assert/strict";
import { computeClsiEp39SurrogateSample, parseStrictFinite } from "../src/stats/column/clsi-ep39-surrogate-sample";

assert.equal(parseStrictFinite("100"), 100);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp39SurrogateSample({ nativePredicted: 100, surrogateMeasured: 102.5, allowablePctBias: 5.0 });
assert.ok(r.ok && Math.abs(r.surrogateBias - 2.5) < 1e-9 && Math.abs(r.pctBias - 2.5) < 1e-9 && r.pass);
const fail = computeClsiEp39SurrogateSample({ nativePredicted: 100, surrogateMeasured: 112, allowablePctBias: 5.0 });
assert.ok(fail.ok && !fail.pass && fail.verdict === "MATRIX EFFECT DETECTED");
assert.ok(!computeClsiEp39SurrogateSample({ nativePredicted: 0, surrogateMeasured: 100, allowablePctBias: 5 }).ok);
assert.ok(!computeClsiEp39SurrogateSample({ nativePredicted: 100, surrogateMeasured: 100, allowablePctBias: 0 }).ok);
console.log("1/1 clsi-ep39-surrogate-sample tests passed.");
