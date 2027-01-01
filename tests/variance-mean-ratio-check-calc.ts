// Batch 224 targeted pins: variance-mean-ratio-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeVmrRatio, computeVmrVariance } from "../src/lib/variance-mean-ratio-check-calc";
const a = computeVmrRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeVmrVariance({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ratio - (3)) < 1e-9 * Math.max(1, Math.abs(3)), String((a as any).ratio));
assert.ok(Math.abs((b as any).variance - (30)) < 1e-9 * Math.max(1, Math.abs(30)), String((b as any).variance));
assert.ok(!computeVmrRatio({ variance: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeVmrRatio({ variance: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeVmrRatio({ mean: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeVmrVariance({ ratio: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeVmrRatio({ variance: 0 }) as any).ratio, 0, "zero variance allowed");
assert.equal((computeVmrVariance({ ratio: 0 }) as any).variance, 0, "zero ratio allowed");
console.log("ok   variance-mean-ratio-check-calc tests passed");
