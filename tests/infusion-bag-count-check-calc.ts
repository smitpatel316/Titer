// Batch 226 targeted pins: infusion-bag-count-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeIbcCount, computeIbcTotal } from "../src/lib/infusion-bag-count-check-calc";
const a = computeIbcCount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeIbcTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).bagCount - (3)) < 1e-9 * Math.max(1, Math.abs(3)), String((a as any).bagCount));
assert.ok(Math.abs((b as any).totalInfusionVolumeMl - (3000)) < 1e-9 * Math.max(1, Math.abs(3000)), String((b as any).totalInfusionVolumeMl));
assert.ok(!computeIbcCount({ totalInfusionVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeIbcCount({ totalInfusionVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeIbcCount({ totalInfusionVolumeMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeIbcTotal({ bagCount: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeIbcCount({ totalInfusionVolumeMl: 0 }) as any).bagCount, 0, "zero infusion volume gives zero bags");
assert.ok(!computeIbcCount({ totalInfusionVolumeMl: 2500 }).ok, "fractional bag count rejected");
const exact = computeIbcCount({ totalInfusionVolumeMl: 1234567, volumePerBagMl: 1 }) as any; assert.ok(exact.ok && exact.tableData.rows[0][1] === "1234567", "whole bag count displays exactly");
const scaled = computeIbcCount({ totalInfusionVolumeMl: 995902842.501, volumePerBagMl: 99.981 }) as any; assert.ok(scaled.ok && scaled.bagCount === 9960921, "scale-aware whole-count tolerance");
assert.equal((computeIbcTotal({ bagCount: (a as any).bagCount, volumePerBagMl: 1000 }) as any).totalInfusionVolumeMl, 3000, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "3", "display pin");
console.log("ok   infusion-bag-count-check-calc tests passed");
