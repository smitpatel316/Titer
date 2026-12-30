import assert from "node:assert/strict";
import { computeMichaelBinary, parseMichaelBinaryText } from "../src/stats/column/michael-binary-sim";
assert.equal(parseMichaelBinaryText("10 2 2 10").ok, true);
const r = computeMichaelBinary({ a: 10, b: 2, c: 2, d: 10 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.michaelM - 12 / 13) < 1e-12);
assert.equal(computeMichaelBinary({ a: 0, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   michael-binary-sim tests passed");
