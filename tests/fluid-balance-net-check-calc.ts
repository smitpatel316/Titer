// Batch 222 targeted pins: fluid-balance-net-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeFbnNet, computeFbnIntake } from "../src/lib/fluid-balance-net-check-calc";
const a = computeFbnNet({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeFbnIntake({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).netMl - (500.0)) < 1e-9 * Math.max(1, Math.abs(500.0)), String((a as any).netMl));
assert.ok(Math.abs((b as any).intakeMl - (2500.0)) < 1e-9 * Math.max(1, Math.abs(2500.0)), String((b as any).intakeMl));
assert.ok(!computeFbnNet({ intakeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeFbnNet({ intakeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeFbnNet({ intakeMl: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeFbnIntake({ netMl: -3000 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   fluid-balance-net-check-calc tests passed");
