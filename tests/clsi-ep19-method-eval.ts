import assert from "node:assert/strict";
import { computeClsiEp19MethodEval, parseStrictFinite } from "../src/stats/column/clsi-ep19-method-eval";

assert.equal(parseStrictFinite("102"), 102);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp19MethodEval({ measuredMean: 102, referenceMean: 100, sd: 2.0, teaPct: 10.0 });
assert.ok(
  r.ok &&
    Math.abs(r.biasPct - 2) < 1e-9 &&
    Math.abs(r.recoveryPct - 102) < 1e-9 &&
    Math.abs(r.totalErrPct - (2 + 1.65 * (200 / 102))) < 1e-9 &&
    r.pass,
);
assert.ok(!computeClsiEp19MethodEval({ measuredMean: 0, referenceMean: 100, sd: 2, teaPct: 10 }).ok);
assert.ok(!computeClsiEp19MethodEval({ measuredMean: 102, referenceMean: 100, sd: 2, teaPct: 0 }).ok);
console.log("1/1 clsi-ep19-method-eval tests passed.");
