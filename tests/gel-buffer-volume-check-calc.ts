// Batch 225 targeted pins: gel-buffer-volume-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeGbvTotal, computeGbvGels } from "../src/lib/gel-buffer-volume-check-calc";
const a = computeGbvTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeGbvGels({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalBufferMl - (2000)) < 1e-9 * Math.max(1, Math.abs(2000)), String((a as any).totalBufferMl));
assert.ok(Math.abs((b as any).gelCount - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((b as any).gelCount));
assert.ok(!computeGbvTotal({ bufferPerGelMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeGbvTotal({ bufferPerGelMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeGbvTotal({ gelCount: 2.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeGbvGels({ bufferPerGelMl: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeGbvTotal({ gelCount: 0 }) as any).totalBufferMl, 0, "zero gels need zero buffer");
assert.ok(!computeGbvGels({ totalBufferMl: 2100 }).ok, "non-whole implied gel count rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((2000).toPrecision(6))), "sig-fig display pin");
console.log("ok   gel-buffer-volume-check-calc tests passed");
