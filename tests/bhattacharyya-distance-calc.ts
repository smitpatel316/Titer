import assert from "node:assert/strict";
import { computeBhattacharyyaDistance, parseBhattacharyyaText } from "../src/stats/column/bhattacharyya-distance-calc";

const p = parseBhattacharyyaText("10.0 10.5 11.2 10.8 11.0\n13.0 13.4 12.8 13.6 13.1");
assert.equal(p.ok, true);
const r = computeBhattacharyyaDistance(p);
assert.equal(r.ok, true);
assert.ok(r.distance > 1 && r.coefficient > 0 && r.coefficient < 0.5);
assert.equal(computeBhattacharyyaDistance({ groupA: [1, 1, 1], groupB: [2, 3, 4] }).ok, false);
console.log("ok   bhattacharyya-distance-calc tests passed");
