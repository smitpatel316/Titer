import assert from "node:assert/strict";
import { computeScottPi, parseScottPiText } from "../src/stats/column/scott-pi-binary";
assert.equal(parseScottPiText("18 2 2 18").ok, true);
const r = computeScottPi({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.scottPi - 0.8) < 1e-12);
assert.equal(computeScottPi({ a: 10, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   scott-pi-binary tests passed");
