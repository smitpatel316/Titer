import assert from "node:assert/strict";
import { computeCohenH, parseCohenHText } from "../src/stats/grouped/cohen-h-proportions";
const r = computeCohenH({ p1: 0.5, p2: 0.3 });
assert.ok(r.ok && r.h > 0.4 && r.h < 0.42 && Math.abs(r.riskDifference - 0.2) < 1e-12);
const p = parseCohenHText("p1,p2\n0.5,0.3");
assert.ok(p.ok && p.p1 === 0.5);
assert.ok(!parseCohenHText("NaN,0.3").ok);
assert.ok(!computeCohenH({ p1: 1.2, p2: 0.3 }).ok);
console.log("1/1 cohen-h-proportions tests passed.");
