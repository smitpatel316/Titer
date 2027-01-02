import assert from "node:assert/strict";
import { computeLoevingerH, parseLoevingerText } from "../src/stats/column/loevinger-h-assoc";
assert.equal(parseLoevingerText("18 2 2 18").ok, true);
const r = computeLoevingerH({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.loevingerH - 0.8) < 1e-12); assert.equal(r.guttmanErrors, 2);
assert.equal(computeLoevingerH({ a: 10, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   loevinger-h-assoc tests passed");
