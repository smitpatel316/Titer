import assert from "node:assert/strict";
import { computeOchiaiBinary, parseOchiaiBinaryText } from "../src/stats/column/ochiai-binary-sim";
assert.equal(parseOchiaiBinaryText("9 7 7").ok, true);
const r = computeOchiaiBinary({ a: 9, b: 7, c: 7 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.ochiaiSim - 9 / 16) < 1e-12);
assert.equal(computeOchiaiBinary({ a: 0, b: 0, c: 5 }).ok, false);
console.log("ok   ochiai-binary-sim tests passed");
