// Batch 227 targeted pins: fluid-intake-per-kg-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeFipPerKg, computeFipTotal } from "../src/lib/fluid-intake-per-kg-check-calc";
const a = computeFipPerKg({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeFipTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).fluidPerKgMl - (30)) < 1e-9 * Math.max(1, Math.abs(30)), String((a as any).fluidPerKgMl));
assert.ok(Math.abs((b as any).totalFluidMl - (2100)) < 1e-9 * Math.max(1, Math.abs(2100)), String((b as any).totalFluidMl));
assert.ok(!computeFipPerKg({ totalFluidMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeFipPerKg({ totalFluidMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeFipPerKg({ totalFluidMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeFipTotal({ fluidPerKgMl: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeFipPerKg({ totalFluidMl: 0 }) as any).fluidPerKgMl, 0, "zero intake gives zero per-kg intake");
assert.equal((computeFipTotal({ fluidPerKgMl: 0 }) as any).totalFluidMl, 0, "zero per-kg intake gives zero total");
assert.equal((computeFipTotal({ fluidPerKgMl: (a as any).fluidPerKgMl, bodyWeightKg: 70 }) as any).totalFluidMl, 2100, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "30", "display pin");
console.log("ok   fluid-intake-per-kg-check-calc tests passed");
