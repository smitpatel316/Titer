// Batch 224 targeted pins: f-ratio-variances-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeFrvRatio, computeFrvVariance } from "../src/lib/f-ratio-variances-check-calc";
const a = computeFrvRatio({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeFrvVariance({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ratio - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((a as any).ratio));
assert.ok(Math.abs((b as any).firstVariance - (18)) < 1e-9 * Math.max(1, Math.abs(18)), String((b as any).firstVariance));
assert.ok(!computeFrvRatio({ firstVariance: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeFrvRatio({ firstVariance: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeFrvRatio({ secondVariance: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeFrvVariance({ ratio: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeFrvRatio({ firstVariance: 0 }) as any).ratio, 0, "zero first variance allowed");
assert.equal((computeFrvVariance({ ratio: 0 }) as any).firstVariance, 0, "zero F ratio allowed");
console.log("ok   f-ratio-variances-check-calc tests passed");
