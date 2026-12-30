import assert from "node:assert/strict";
import { computeClsiEp33DriftVerify, parseDriftSeriesText } from "../src/stats/column/clsi-ep33-drift-verify";
const p = parseDriftSeriesText("100 100.5 101 101.2 101.8 102");
assert.equal(p.ok, true);
const r = computeClsiEp33DriftVerify(p);
assert.equal(r.ok, true);
assert.equal(r.verdict, "Pass");
assert.equal(computeClsiEp33DriftVerify({ values: [-1, 1, -1, 1] }).ok, false);
console.log("ok   clsi-ep33-drift-verify tests passed");
