// Batch 218 targeted pins: urine-output-oliguria-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeUriRate, computeUriTarget } from "../src/lib/urine-output-oliguria-check-calc";
const a = computeUriRate({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeUriTarget({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rateMlKgH - 240/6/70) < 1e-12);
assert.ok(!computeUriRate({ volumeMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeUriRate({ volumeMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeUriRate({ volumeMl: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   urine-output-oliguria-check-calc tests passed");
