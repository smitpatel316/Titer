// Batch 219 targeted pins: loading-dose-vd-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeLdvDose, computeLdvTarget } from "../src/lib/loading-dose-vd-check-calc";
const a = computeLdvDose({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeLdvTarget({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).loadingDoseMg - (500)) < 1e-9, String((a as any).loadingDoseMg));
assert.ok(!computeLdvDose({ vdL: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeLdvDose({ vdL: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeLdvDose({ vdL: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   loading-dose-vd-check-calc tests passed");
