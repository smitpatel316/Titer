// Batch 224 targeted pins: elimination-rate-constant-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeErkRate, computeErkHalfLife } from "../src/lib/elimination-rate-constant-check-calc";
const a = computeErkRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeErkHalfLife({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ratePerHour - (0.11552453009332421)) < 1e-9 * Math.max(1, Math.abs(0.11552453009332421)), String((a as any).ratePerHour));
assert.ok(Math.abs((b as any).halfLifeHours - (6)) < 1e-9 * Math.max(1, Math.abs(6)), String((b as any).halfLifeHours));
assert.ok(!computeErkRate({ halfLifeHours: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeErkRate({ halfLifeHours: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeErkRate({ halfLifeHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeErkHalfLife({ ratePerHour: 0 } as never).ok, "second-mode invalid bound rejected");
assert.ok(!computeErkRate({ halfLifeHours: -6 }).ok, "negative half-life rejected");
assert.ok(!computeErkHalfLife({ ratePerHour: -0.1 }).ok, "negative rate constant rejected");
console.log("ok   elimination-rate-constant-check-calc tests passed");
