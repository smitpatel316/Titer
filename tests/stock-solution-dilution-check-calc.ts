// Batch 219 targeted pins: stock-solution-dilution-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeStkVolume, computeStkFactor } from "../src/lib/stock-solution-dilution-check-calc";
const a = computeStkVolume({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeStkFactor({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).stockVolumeMl - (5)) < 1e-9, String((a as any).stockVolumeMl));
assert.ok(!computeStkVolume({ stockConc: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeStkVolume({ stockConc: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeStkVolume({ stockConc: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   stock-solution-dilution-check-calc tests passed");
