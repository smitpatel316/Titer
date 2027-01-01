// Batch 225 targeted pins: waist-hip-ratio-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeWhrRatio, computeWhrWaist } from "../src/lib/waist-hip-ratio-check-calc";
const a = computeWhrRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeWhrWaist({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).waistHipRatio - (0.84)) < 1e-9 * Math.max(1, Math.abs(0.84)), String((a as any).waistHipRatio));
assert.ok(Math.abs((b as any).waistCm - (84)) < 1e-9 * Math.max(1, Math.abs(84)), String((b as any).waistCm));
assert.ok(!computeWhrRatio({ waistCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeWhrRatio({ waistCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeWhrRatio({ hipCm: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeWhrWaist({ waistHipRatio: -0.1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeWhrRatio({ waistCm: 0 }) as any).waistHipRatio, 0, "zero waist gives zero ratio");
assert.ok(!computeWhrWaist({ waistHipRatio: 11 }).ok, "ratio above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((0.84).toPrecision(6))), "sig-fig display pin");
console.log("ok   waist-hip-ratio-check-calc tests passed");
