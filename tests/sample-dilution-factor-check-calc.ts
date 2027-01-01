// Batch 223 targeted pins: sample-dilution-factor-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeSdfFactor, computeSdfInitial } from "../src/lib/sample-dilution-factor-check-calc";
const a = computeSdfFactor({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeSdfInitial({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).dilutionFactor - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((a as any).dilutionFactor));
assert.ok(Math.abs((b as any).initialVolumeMl - (5)) < 1e-9 * Math.max(1, Math.abs(5)), String((b as any).initialVolumeMl));
assert.ok(!computeSdfFactor({ finalVolumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeSdfFactor({ finalVolumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeSdfFactor({ finalVolumeMl: 4 } as never).ok, "invalid bound rejected");
assert.ok(!computeSdfInitial({ dilutionFactor: 0.5 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   sample-dilution-factor-check-calc tests passed");
