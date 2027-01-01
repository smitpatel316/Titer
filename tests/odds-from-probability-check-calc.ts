// Batch 222 targeted pins: odds-from-probability-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeOfpOdds, computeOfpProbability } from "../src/lib/odds-from-probability-check-calc";
const a = computeOfpOdds({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeOfpProbability({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).odds - (3.0)) < 1e-9 * Math.max(1, Math.abs(3.0)), String((a as any).odds));
assert.ok(Math.abs((b as any).probability - (0.75)) < 1e-9 * Math.max(1, Math.abs(0.75)), String((b as any).probability));
assert.ok(!computeOfpOdds({ probability: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeOfpOdds({ probability: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeOfpOdds({ probability: 1 } as never).ok, "invalid bound rejected");
assert.equal((computeOfpProbability({ odds: 0 } as never) as any).probability, 0, "second-mode zero odds allowed (sweep204)");
console.log("ok   odds-from-probability-check-calc tests passed");
