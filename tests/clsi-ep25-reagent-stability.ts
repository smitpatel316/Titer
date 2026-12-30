import assert from "node:assert/strict";
import { computeClsiEp25ReagentStability, parseStabilityPairsText } from "../src/stats/xy/clsi-ep25-reagent-stability";

const p = parseStabilityPairsText("0 100\n3 99.5\n6 99.1\n9 98.4\n12 97.9");
assert.ok(p.ok && p.points.length === 5);
const r = computeClsiEp25ReagentStability({ points: p.points, driftLimit: 5, tTarget: 12 });
assert.ok(r.ok && r.slope < 0 && r.withinLimit && r.estimatedShelfLife !== null && r.estimatedShelfLife > 20);

const fail = computeClsiEp25ReagentStability({ points: p.points, driftLimit: 1, tTarget: 12 });
assert.ok(fail.ok && !fail.withinLimit);
assert.ok(!parseStabilityPairsText("0 100\n3 99.5\n6 99.1").ok);
assert.ok(!parseStabilityPairsText("NaN 100\n3 99.5\n6 99.1\n9 98.4").ok);
console.log("1/1 clsi-ep25-reagent-stability tests passed.");
