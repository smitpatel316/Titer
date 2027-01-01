// Batch 226 targeted pins: mean-from-total-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeMftMean, computeMftTotal } from "../src/lib/mean-from-total-check-calc";
const a = computeMftMean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMftTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).meanValue - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((a as any).meanValue));
assert.ok(Math.abs((b as any).totalValue - (240)) < 1e-9 * Math.max(1, Math.abs(240)), String((b as any).totalValue));
assert.ok(!computeMftMean({ totalValue: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMftMean({ totalValue: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeMftMean({ totalValue: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeMftTotal({ meanValue: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeMftMean({ totalValue: 0 }) as any).meanValue, 0, "zero total gives zero mean");
assert.equal((computeMftTotal({ meanValue: 0 }) as any).totalValue, 0, "zero mean gives zero total");
assert.equal((computeMftMean({ totalValue: -240 }) as any).meanValue, -20, "signed total gives signed mean");
assert.equal((computeMftTotal({ meanValue: (a as any).meanValue, sampleCount: 12 }) as any).totalValue, 240, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "20", "display pin");
console.log("ok   mean-from-total-check-calc tests passed");
