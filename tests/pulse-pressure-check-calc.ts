// Batch 224 targeted pins: pulse-pressure-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computePprPulse, computePprSystolic } from "../src/lib/pulse-pressure-check-calc";
const a = computePprPulse({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePprSystolic({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).pulsePressureMmHg - (40)) < 1e-9 * Math.max(1, Math.abs(40)), String((a as any).pulsePressureMmHg));
assert.ok(Math.abs((b as any).systolicMmHg - (120)) < 1e-9 * Math.max(1, Math.abs(120)), String((b as any).systolicMmHg));
assert.ok(!computePprPulse({ systolicMmHg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePprPulse({ systolicMmHg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePprPulse({ systolicMmHg: 70 } as never).ok, "invalid bound rejected");
assert.ok(!computePprSystolic({ pulsePressureMmHg: -5 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePprPulse({ systolicMmHg: 80, diastolicMmHg: 80 }) as any).pulsePressureMmHg, 0, "zero pulse pressure allowed");
assert.ok(!computePprSystolic({ diastolicMmHg: 990, pulsePressureMmHg: 40 }).ok, "implied systolic above range rejected");
console.log("ok   pulse-pressure-check-calc tests passed");
