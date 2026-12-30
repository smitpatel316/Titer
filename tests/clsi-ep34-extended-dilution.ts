import assert from "node:assert/strict";
import { computeClsiEp34ExtendedDilution, parseEp34DilutionText } from "../src/stats/xy/clsi-ep34-extended-dilution";

const p = parseEp34DilutionText("98 100\n101 100\n99 100\n102 100");
assert.ok(p.ok && p.points.length === 4);
const r = computeClsiEp34ExtendedDilution({ points: p.points, dilutionFactor: 10, allowablePct: 5 });
assert.ok(r.ok && r.passed && Math.abs(r.meanRecoveryPct - 100) < 1e-6);
assert.ok(!computeClsiEp34ExtendedDilution({ points: p.points, dilutionFactor: 1 }).ok);
assert.ok(!parseEp34DilutionText("NaN 100\n100 100\n100 100").ok);
console.log("1/1 clsi-ep34-extended-dilution tests passed.");
