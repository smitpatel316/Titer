// Batch 218 targeted pins: dose-banding-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBanNearest, computeBanDeviationGate } from "../src/lib/dose-banding-check-calc";
const a = computeBanNearest({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBanDeviationGate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).bandedMg, 750);
assert.ok(!computeBanNearest({ calculatedMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBanNearest({ calculatedMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBanNearest({ calculatedMg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   dose-banding-check-calc tests passed");
