// Batch 227 targeted pins: z-score-value-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeZsvZ, computeZsvValue } from "../src/lib/z-score-value-check-calc";
const a = computeZsvZ({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeZsvValue({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).zScore - (1.5)) < 1e-9 * Math.max(1, Math.abs(1.5)), String((a as any).zScore));
assert.ok(Math.abs((b as any).observedValue - (85)) < 1e-9 * Math.max(1, Math.abs(85)), String((b as any).observedValue));
assert.ok(!computeZsvZ({ observedValue: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeZsvZ({ observedValue: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeZsvZ({ observedValue: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeZsvValue({ meanValue: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeZsvZ({ observedValue: 70, meanValue: 70 }) as any).zScore, 0, "observed equal to mean gives zero z score");
assert.equal((computeZsvValue({ zScore: 0 }) as any).observedValue, 70, "zero z score gives the mean");
assert.ok(!computeZsvZ({ standardDeviation: 0 }).ok, "zero standard deviation rejected (denominator)");
assert.equal((computeZsvValue({ meanValue: 70, zScore: (a as any).zScore, standardDeviation: 10 }) as any).observedValue, 85, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "1.5", "display pin");
console.log("ok   z-score-value-check-calc tests passed");
