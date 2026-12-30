import assert from "node:assert/strict";
import { computeClsiEp29Traceability, parseStrictFinite } from "../src/stats/column/clsi-ep29-traceability";

assert.equal(parseStrictFinite("1.5"), 1.5);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp29Traceability({ uRw: 1.5, uCal: 0.8, uBias: 0.6, tea: 5.0 });
assert.ok(
  r.ok &&
    Math.abs(r.combinedU - Math.sqrt(3.25)) < 1e-9 &&
    Math.abs(r.expandedU - 2 * Math.sqrt(3.25)) < 1e-9 &&
    Math.abs(r.pctRw + r.pctCal + r.pctBias - 100) < 1e-9 &&
    r.pass,
);
const fail = computeClsiEp29Traceability({ uRw: 2.5, uCal: 1.0, uBias: 1.0, tea: 5.0 });
assert.ok(fail.ok && !fail.pass);
assert.ok(!computeClsiEp29Traceability({ uRw: 0, uCal: 0, uBias: 0, tea: 5.0 }).ok);
assert.ok(!computeClsiEp29Traceability({ uRw: 1, uCal: 1, uBias: 1, tea: 0 }).ok);
console.log("1/1 clsi-ep29-traceability tests passed.");
