// Batch 219 targeted pins: body-surface-area-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBsaMosteller, computeBsaDose } from "../src/lib/body-surface-area-check-calc";
const a = computeBsaMosteller({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBsaDose({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).bsaM2 - (1.8446619684315546)) < 1e-9, String((a as any).bsaM2));
assert.ok(!computeBsaMosteller({ heightCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBsaMosteller({ heightCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBsaMosteller({ heightCm: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   body-surface-area-check-calc tests passed");
