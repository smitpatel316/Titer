// Batch 226 targeted pins: clearance-per-kg-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeCpkPerKg, computeCpkTotal } from "../src/lib/clearance-per-kg-check-calc";
const a = computeCpkPerKg({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCpkTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).clearanceMlPerMinPerKg - (6)) < 1e-9 * Math.max(1, Math.abs(6)), String((a as any).clearanceMlPerMinPerKg));
assert.ok(Math.abs((b as any).totalClearanceMlPerMin - (420)) < 1e-9 * Math.max(1, Math.abs(420)), String((b as any).totalClearanceMlPerMin));
assert.ok(!computeCpkPerKg({ totalClearanceMlPerMin: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCpkPerKg({ totalClearanceMlPerMin: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCpkPerKg({ totalClearanceMlPerMin: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeCpkTotal({ clearanceMlPerMinPerKg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCpkPerKg({ totalClearanceMlPerMin: 0 }) as any).clearanceMlPerMinPerKg, 0, "zero total clearance gives zero clearance per kg");
assert.equal((computeCpkTotal({ clearanceMlPerMinPerKg: 0 }) as any).totalClearanceMlPerMin, 0, "zero clearance per kg gives zero total clearance");
assert.equal((computeCpkTotal({ clearanceMlPerMinPerKg: (a as any).clearanceMlPerMinPerKg, bodyWeightKg: 70 }) as any).totalClearanceMlPerMin, 420, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "6", "display pin");
console.log("ok   clearance-per-kg-check-calc tests passed");
