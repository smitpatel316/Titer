import assert from "node:assert/strict";
import { computeBraunBlanquet, parseBraunBlanquetText } from "../src/stats/column/braun-blanquet-sim";
assert.equal(parseBraunBlanquetText("12 4 8").ok, true);
const r = computeBraunBlanquet({ a: 12, b: 4, c: 8 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.bbSim - 0.6) < 1e-12); assert.ok(Math.abs(r.simpsonOverlap - 0.75) < 1e-12);
assert.equal(computeBraunBlanquet({ a: 0, b: 0, c: 4 }).ok, false);
console.log("ok   braun-blanquet-sim tests passed");
