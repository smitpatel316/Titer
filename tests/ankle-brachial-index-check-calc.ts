// Batch 225 targeted pins: ankle-brachial-index-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeAbiIndex, computeAbiAnkle } from "../src/lib/ankle-brachial-index-check-calc";
const a = computeAbiIndex({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAbiAnkle({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).ankleBrachialIndex - (0.96)) < 1e-9 * Math.max(1, Math.abs(0.96)), String((a as any).ankleBrachialIndex));
assert.ok(Math.abs((b as any).ankleSystolicMmHg - (120)) < 1e-9 * Math.max(1, Math.abs(120)), String((b as any).ankleSystolicMmHg));
assert.ok(!computeAbiIndex({ ankleSystolicMmHg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAbiIndex({ ankleSystolicMmHg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAbiIndex({ brachialSystolicMmHg: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeAbiAnkle({ ankleBrachialIndex: -0.1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeAbiIndex({ ankleSystolicMmHg: 0 }) as any).ankleBrachialIndex, 0, "zero ankle pressure gives zero index");
assert.ok(!computeAbiAnkle({ ankleBrachialIndex: 9 }).ok, "implied ankle pressure above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((0.96).toPrecision(6))), "sig-fig display pin");
console.log("ok   ankle-brachial-index-check-calc tests passed");
