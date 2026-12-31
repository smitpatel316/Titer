// Batch 220 targeted pins: linear-interpolation-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeLinY, computeLinX } from "../src/lib/linear-interpolation-check-calc";
const a = computeLinY({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeLinX({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).y - (20)) < 1e-9, String((a as any).y));
assert.ok(Math.abs((b as any).x - (5)) < 1e-9, String((b as any).x));
assert.ok(!computeLinY({ x2: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeLinY({ x2: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeLinY({ x2: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeLinX({ y2: 10 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   linear-interpolation-check-calc tests passed");
