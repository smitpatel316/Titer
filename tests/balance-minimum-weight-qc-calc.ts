// Batch 218 targeted pins: balance-minimum-weight-qc defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeBalMinWeight, computeBalWeighingGate } from "../src/lib/balance-minimum-weight-qc-calc";
const a = computeBalMinWeight({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBalWeighingGate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).minWeightMg - 200) < 1e-9);
assert.ok(!computeBalMinWeight({ repeatabilitySdMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBalMinWeight({ repeatabilitySdMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBalMinWeight({ repeatabilitySdMg: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   balance-minimum-weight-qc-calc tests passed");
