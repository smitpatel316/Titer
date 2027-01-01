// Batch 226 targeted pins: exposure-per-dose-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeEpdExposure, computeEpdAuc } from "../src/lib/exposure-per-dose-check-calc";
const a = computeEpdExposure({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeEpdAuc({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).exposurePerDoseHourPerL - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((a as any).exposurePerDoseHourPerL));
assert.ok(Math.abs((b as any).aucMgHourPerL - (120)) < 1e-9 * Math.max(1, Math.abs(120)), String((b as any).aucMgHourPerL));
assert.ok(!computeEpdExposure({ aucMgHourPerL: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeEpdExposure({ aucMgHourPerL: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeEpdExposure({ aucMgHourPerL: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeEpdAuc({ exposurePerDoseHourPerL: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeEpdExposure({ aucMgHourPerL: 0 }) as any).exposurePerDoseHourPerL, 0, "zero AUC gives zero exposure per dose");
assert.equal((computeEpdAuc({ exposurePerDoseHourPerL: 0 }) as any).aucMgHourPerL, 0, "zero exposure per dose gives zero AUC");
assert.equal((computeEpdAuc({ exposurePerDoseHourPerL: (a as any).exposurePerDoseHourPerL, doseMg: 30 }) as any).aucMgHourPerL, 120, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "4", "display pin");
console.log("ok   exposure-per-dose-check-calc tests passed");
