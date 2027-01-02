import assert from "node:assert/strict";
import { computeFagerMcGowan, parseFagerMcGowanText } from "../src/stats/column/fager-mcgowan-sim";
assert.equal(parseFagerMcGowanText("18 2 2 18").ok, true);
const r = computeFagerMcGowan({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.fagerMcGowan - (0.9 - 1 / (2 * Math.sqrt(20)))) < 1e-12);
assert.equal(computeFagerMcGowan({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   fager-mcgowan-sim tests passed");
