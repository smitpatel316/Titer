// Batch 225 targeted pins: variance-of-mean-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeVomVarianceMean, computeVomVariance } from "../src/lib/variance-of-mean-check-calc";
const a = computeVomVarianceMean({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeVomVariance({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).varianceOfMean - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((a as any).varianceOfMean));
assert.ok(Math.abs((b as any).variance - (36)) < 1e-9 * Math.max(1, Math.abs(36)), String((b as any).variance));
assert.ok(!computeVomVarianceMean({ variance: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeVomVarianceMean({ variance: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeVomVarianceMean({ sampleSize: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeVomVariance({ varianceOfMean: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeVomVarianceMean({ variance: 0 }) as any).varianceOfMean, 0, "zero variance gives zero variance of the mean");
assert.ok(!computeVomVariance({ varianceOfMean: 1000000000000, sampleSize: 2 }).ok, "implied variance above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((4).toPrecision(6))), "sig-fig display pin");
console.log("ok   variance-of-mean-check-calc tests passed");
