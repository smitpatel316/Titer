// Batch 225 targeted pins: aliquot-count-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeAlqCount, computeAlqTotal } from "../src/lib/aliquot-count-check-calc";
const a = computeAlqCount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAlqTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).aliquotCount - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((a as any).aliquotCount));
assert.ok(Math.abs((b as any).totalVolumeUl - (1000)) < 1e-9 * Math.max(1, Math.abs(1000)), String((b as any).totalVolumeUl));
assert.ok(!computeAlqCount({ totalVolumeUl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAlqCount({ totalVolumeUl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAlqCount({ totalVolumeUl: 1025 } as never).ok, "invalid bound rejected");
assert.ok(!computeAlqTotal({ aliquotVolumeUl: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeAlqCount({ totalVolumeUl: 0 }) as any).aliquotCount, 0, "zero total volume gives zero aliquots");
assert.ok(!computeAlqTotal({ aliquotCount: 2.5 }).ok, "fractional aliquot count rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((20).toPrecision(6))), "sig-fig display pin");
console.log("ok   aliquot-count-check-calc tests passed");
