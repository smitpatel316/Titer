// Batch 221 targeted pins: percent-inhibition-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePihPercent, computePihTreated } from "../src/lib/percent-inhibition-check-calc";
const a = computePihPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePihTreated({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).inhibitionPercent - (75.0)) < 1e-9 * Math.max(1, Math.abs(75.0)), String((a as any).inhibitionPercent));
assert.ok(Math.abs((b as any).treatedSignal - (25.0)) < 1e-9 * Math.max(1, Math.abs(25.0)), String((b as any).treatedSignal));
assert.ok(!computePihPercent({ controlSignal: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePihPercent({ controlSignal: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePihPercent({ controlSignal: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computePihTreated({ inhibitionPercent: 101 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   percent-inhibition-check-calc tests passed");
