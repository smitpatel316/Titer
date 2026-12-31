// Batch 220 targeted pins: infusion-rate-mlhr-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeIfrRate, computeIfrDuration } from "../src/lib/infusion-rate-mlhr-check-calc";
const a = computeIfrRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeIfrDuration({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rateMlPerHour - (125)) < 1e-9, String((a as any).rateMlPerHour));
assert.ok(Math.abs((b as any).durationHours - (4)) < 1e-9, String((b as any).durationHours));
assert.ok(!computeIfrRate({ durationHours: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeIfrRate({ durationHours: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeIfrRate({ durationHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeIfrDuration({ rateMlPerHour: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   infusion-rate-mlhr-check-calc tests passed");
