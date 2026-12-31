// Batch 218 targeted pins: conductivity-tds-water-qc defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeConTds, computeConUltrapureGate } from "../src/lib/conductivity-tds-water-qc-calc";
const a = computeConTds({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeConUltrapureGate({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.equal((a as any).tdsPpm, 1); assert.equal((a as any).resistivityMohmCm, 0.5);
assert.ok(!computeConTds({ conductivityUsCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeConTds({ conductivityUsCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeConTds({ conductivityUsCm: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   conductivity-tds-water-qc-calc tests passed");
