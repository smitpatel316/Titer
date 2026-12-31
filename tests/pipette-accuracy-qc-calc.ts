// Batch 218 targeted pins: pipette-accuracy-qc defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePipAccuracy, computePipCorrection } from "../src/lib/pipette-accuracy-qc-calc";
const a = computePipAccuracy({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePipCorrection({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).errorPct - -0.8) < 1e-9);
assert.ok(!computePipAccuracy({ nominalUl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePipAccuracy({ nominalUl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePipAccuracy({ nominalUl: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   pipette-accuracy-qc-calc tests passed");
