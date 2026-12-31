// Batch 221 targeted pins: receptor-occupancy-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeRcpOcc, computeRcpLigand } from "../src/lib/receptor-occupancy-check-calc";
const a = computeRcpOcc({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRcpLigand({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).occupancyPercent - (50.0)) < 1e-9 * Math.max(1, Math.abs(50.0)), String((a as any).occupancyPercent));
assert.ok(Math.abs((b as any).ligandConcentration - (10.0)) < 1e-9 * Math.max(1, Math.abs(10.0)), String((b as any).ligandConcentration));
assert.ok(!computeRcpOcc({ kd: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRcpOcc({ kd: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRcpOcc({ kd: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeRcpLigand({ occupancyPercent: 100 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   receptor-occupancy-check-calc tests passed");
