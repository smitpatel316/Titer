import assert from "node:assert/strict";
import { computeClsiEp12Qualitative } from "../src/stats/contingency/clsi-ep12-qualitative";

const r = computeClsiEp12Qualitative({ tp: 48, fp: 3, fn: 2, tn: 57 });
assert.ok(r.ok && Math.abs(r.ppaPct - 96) < 1e-6 && Math.abs(r.npaPct - 95) < 1e-6 && r.kappa > 0.9);
assert.ok(!computeClsiEp12Qualitative({ tp: 0, fp: 5, fn: 0, tn: 10 }).ok);
console.log("1/1 clsi-ep12-qualitative tests passed.");