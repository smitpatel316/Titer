// Batch 226 targeted pins: residual-value-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeRvcResidual, computeRvcObserved } from "../src/lib/residual-value-check-calc";
const a = computeRvcResidual({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRvcObserved({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).residualValue - (2)) < 1e-9 * Math.max(1, Math.abs(2)), String((a as any).residualValue));
assert.ok(Math.abs((b as any).observedValue - (12)) < 1e-9 * Math.max(1, Math.abs(12)), String((b as any).observedValue));
assert.ok(!computeRvcResidual({ observedValue: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRvcResidual({ observedValue: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRvcResidual({ observedValue: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeRvcObserved({ predictedValue: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeRvcResidual({ observedValue: 10, predictedValue: 10 }) as any).residualValue, 0, "equal observed and predicted values give zero residual");
assert.equal((computeRvcObserved({ residualValue: 0 }) as any).observedValue, 10, "zero residual gives observed equal to predicted");
assert.equal((computeRvcResidual({ observedValue: 8 }) as any).residualValue, -2, "signed residual below prediction");
assert.equal((computeRvcObserved({ predictedValue: 10, residualValue: (a as any).residualValue }) as any).observedValue, 12, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "2", "display pin");
console.log("ok   residual-value-check-calc tests passed");
