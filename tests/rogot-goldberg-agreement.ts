import assert from "node:assert/strict";
import { computeRogotGoldberg, parseRogotGoldbergText } from "../src/stats/column/rogot-goldberg-agreement";
assert.equal(parseRogotGoldbergText("18 2 2 18").ok, true);
const r = computeRogotGoldberg({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.rogotA1 - 0.9) < 1e-12);
const rAsym = computeRogotGoldberg({ a: 18, b: 2, c: 2, d: 2 });
assert.equal(rAsym.ok, true); assert.ok(Math.abs(rAsym.rogotA1 - 0.7) < 1e-12);
assert.equal(computeRogotGoldberg({ a: 10, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   rogot-goldberg-agreement tests passed");
