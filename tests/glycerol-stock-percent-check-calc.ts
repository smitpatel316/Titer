// Batch 222 targeted pins: glycerol-stock-percent-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeGspVolume, computeGspPercent } from "../src/lib/glycerol-stock-percent-check-calc";
const a = computeGspVolume({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGspPercent({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).glycerolVolumeMl - (1.5)) < 1e-9 * Math.max(1, Math.abs(1.5)), String((a as any).glycerolVolumeMl));
assert.ok(Math.abs((b as any).glycerolPercent - (15.0)) < 1e-9 * Math.max(1, Math.abs(15.0)), String((b as any).glycerolPercent));
assert.ok(!computeGspVolume({ finalVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGspVolume({ finalVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGspVolume({ glycerolPercent: 101 } as never).ok, "invalid bound rejected");
assert.ok(!computeGspPercent({ glycerolVolumeMl: 11 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   glycerol-stock-percent-check-calc tests passed");
