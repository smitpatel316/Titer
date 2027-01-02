// Batch 227 targeted pins: variance-from-standard-deviation-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeVsdVariance, computeVsdSd } from "../src/lib/variance-from-standard-deviation-check-calc";
const a = computeVsdVariance({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeVsdSd({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).varianceValue - (16)) < 1e-9 * Math.max(1, Math.abs(16)), String((a as any).varianceValue));
assert.ok(Math.abs((b as any).standardDeviation - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((b as any).standardDeviation));
assert.ok(!computeVsdVariance({ standardDeviation: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeVsdVariance({ standardDeviation: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeVsdVariance({ standardDeviation: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeVsdSd({ varianceValue: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeVsdVariance({ standardDeviation: 0 }) as any).varianceValue, 0, "zero standard deviation gives zero variance");
assert.equal((computeVsdSd({ varianceValue: 0 }) as any).standardDeviation, 0, "zero variance gives zero standard deviation");
assert.ok(!computeVsdSd({ varianceValue: -1 }).ok, "negative variance rejected");
assert.equal((computeVsdSd({ varianceValue: (a as any).varianceValue }) as any).standardDeviation, 4, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "16", "display pin");
console.log("ok   variance-from-standard-deviation-check-calc tests passed");
