// Batch 227 targeted pins: range-from-extremes-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeRfeRange, computeRfeMaximum } from "../src/lib/range-from-extremes-check-calc";
const a = computeRfeRange({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRfeMaximum({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rangeValue - (15)) < 1e-9 * Math.max(1, Math.abs(15)), String((a as any).rangeValue));
assert.ok(Math.abs((b as any).maximumValue - (20)) < 1e-9 * Math.max(1, Math.abs(20)), String((b as any).maximumValue));
assert.ok(!computeRfeRange({ maximumValue: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRfeRange({ maximumValue: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRfeRange({ maximumValue: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeRfeMaximum({ minimumValue: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeRfeRange({ maximumValue: 5, minimumValue: 5 }) as any).rangeValue, 0, "equal extremes give zero range");
assert.equal((computeRfeMaximum({ minimumValue: 5, rangeValue: 0 }) as any).maximumValue, 5, "zero range gives maximum equal to minimum");
assert.ok(!computeRfeRange({ maximumValue: 4, minimumValue: 5 }).ok, "paired domain: maximum below minimum rejected");
assert.equal((computeRfeMaximum({ minimumValue: 5, rangeValue: (a as any).rangeValue }) as any).maximumValue, 20, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "15", "display pin");
console.log("ok   range-from-extremes-check-calc tests passed");
