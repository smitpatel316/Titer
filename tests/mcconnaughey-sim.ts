import assert from "node:assert/strict";
import { computeMcConnaughey, parseMcConnaugheyText } from "../src/stats/column/mcconnaughey-sim";
assert.equal(parseMcConnaugheyText("18 2 2 18").ok, true);
const r = computeMcConnaughey({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.mcconnaughey - 0.8) < 1e-12);
assert.equal(computeMcConnaughey({ a: 0, b: 0, c: 5, d: 5 }).ok, false);
console.log("ok   mcconnaughey-sim tests passed");
