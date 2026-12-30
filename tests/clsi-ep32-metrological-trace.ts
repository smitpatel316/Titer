import assert from "node:assert/strict";
import { computeClsiEp32MetrologicalTrace, parseStrictFinite } from "../src/stats/column/clsi-ep32-metrological-trace";

assert.equal(parseStrictFinite("1.2"), 1.2);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp32MetrologicalTrace({ uCalPct: 1, uBiasPct: 0.5, uRwPct: 1.2, kFactor: 2, maxAllowableUPct: 5 });
assert.ok(r.ok && r.pass && Math.abs(r.uCombinedPct - Math.sqrt(2.69)) < 1e-9 && Math.abs(r.uExpandedPct - 2 * Math.sqrt(2.69)) < 1e-9);
assert.ok(!computeClsiEp32MetrologicalTrace({ uCalPct: 0, uBiasPct: 0, uRwPct: 0 }).ok);
assert.ok(!computeClsiEp32MetrologicalTrace({ uCalPct: -1, uBiasPct: 0.5, uRwPct: 1 }).ok);
console.log("1/1 clsi-ep32-metrological-trace tests passed.");
