// Batch 225 targeted pins: cumulative-dose-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeCdoCumulative, computeCdoCycles } from "../src/lib/cumulative-dose-check-calc";
const a = computeCdoCumulative({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCdoCycles({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).cumulativeDoseMg - (450)) < 1e-9 * Math.max(1, Math.abs(450)), String((a as any).cumulativeDoseMg));
assert.ok(Math.abs((b as any).cycleCount - (6)) < 1e-9 * Math.max(1, Math.abs(6)), String((b as any).cycleCount));
assert.ok(!computeCdoCumulative({ dosePerCycleMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCdoCumulative({ dosePerCycleMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCdoCumulative({ cycleCount: 2.5 } as never).ok, "invalid bound rejected");
assert.ok(!computeCdoCycles({ dosePerCycleMg: 0 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCdoCumulative({ cycleCount: 0 }) as any).cumulativeDoseMg, 0, "zero cycles give zero cumulative dose");
assert.ok(!computeCdoCycles({ cumulativeDoseMg: 460 }).ok, "non-whole implied cycle count rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((450).toPrecision(6))), "sig-fig display pin");
console.log("ok   cumulative-dose-check-calc tests passed");
