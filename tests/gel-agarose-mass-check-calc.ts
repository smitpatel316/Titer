// Batch 221 targeted pins: gel-agarose-mass-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeGamMass, computeGamPercent } from "../src/lib/gel-agarose-mass-check-calc";
const a = computeGamMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGamPercent({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).agaroseG - (1.0)) < 1e-9 * Math.max(1, Math.abs(1.0)), String((a as any).agaroseG));
assert.ok(Math.abs((b as any).percentWv - (1.0)) < 1e-9 * Math.max(1, Math.abs(1.0)), String((b as any).percentWv));
assert.ok(!computeGamMass({ volumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGamMass({ volumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGamMass({ volumeMl: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeGamPercent({ volumeMl: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   gel-agarose-mass-check-calc tests passed");
