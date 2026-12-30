import assert from "node:assert/strict";
import { computeClsiEp24CutoffUtility } from "../src/stats/contingency/clsi-ep24-cutoff-utility";

const r = computeClsiEp24CutoffUtility({ tp: 90, fp: 10, fn: 10, tn: 90 });
assert.ok(r.ok && Math.abs(r.sensitivity - 0.9) < 1e-6 && Math.abs(r.specificity - 0.9) < 1e-6 && Math.abs(r.youdenJ - 0.8) < 1e-6);
assert.ok(!computeClsiEp24CutoffUtility({ tp: 0, fp: 10, fn: 0, tn: 90 }).ok);
assert.ok(!computeClsiEp24CutoffUtility({ tp: -1, fp: 10, fn: 10, tn: 90 }).ok);
console.log("1/1 clsi-ep24-cutoff-utility tests passed.");
