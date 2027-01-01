// Batch 225 targeted pins: drug-amount-per-vial-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeDavAmount, computeDavConcentration } from "../src/lib/drug-amount-per-vial-check-calc";
const a = computeDavAmount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDavConcentration({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).drugAmountMg - (200)) < 1e-9 * Math.max(1, Math.abs(200)), String((a as any).drugAmountMg));
assert.ok(Math.abs((b as any).concentrationMgPerMl - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((b as any).concentrationMgPerMl));
assert.ok(!computeDavAmount({ concentrationMgPerMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDavAmount({ concentrationMgPerMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDavAmount({ concentrationMgPerMl: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computeDavConcentration({ vialVolumeMl: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeDavAmount({ vialVolumeMl: 0 }) as any).drugAmountMg, 0, "zero vial volume holds zero drug");
assert.ok(!computeDavConcentration({ drugAmountMg: 1000000000, vialVolumeMl: 1 }).ok, "implied concentration above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((200).toPrecision(6))), "sig-fig display pin");
console.log("ok   drug-amount-per-vial-check-calc tests passed");
