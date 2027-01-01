// Batch 222 targeted pins: mgml-ugml-concentration-check defaults, values, guards, overflow.
import assert from "node:assert/strict";
import { computeCucUgPerMl, computeCucMgPerMl } from "../src/lib/mgml-ugml-concentration-check-calc";
const a = computeCucUgPerMl({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCucMgPerMl({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ugPerMl - (1500.0)) < 1e-9 * Math.max(1, Math.abs(1500.0)), String((a as any).ugPerMl));
assert.ok(Math.abs((b as any).mgPerMl - (1.5)) < 1e-9 * Math.max(1, Math.abs(1.5)), String((b as any).mgPerMl));
assert.ok(!computeCucUgPerMl({ mgPerMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCucUgPerMl({ mgPerMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.equal((computeCucUgPerMl({ mgPerMl: 0 } as never) as any).ugPerMl, 0, "zero concentration allowed (sweep204)");
assert.equal((computeCucMgPerMl({ ugPerMl: 0 } as never) as any).mgPerMl, 0, "second-mode zero allowed (sweep204)");
console.log("ok   mgml-ugml-concentration-check-calc tests passed");
