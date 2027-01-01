// Batch 225 targeted pins: half-life-count-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeHlcCount, computeHlcElapsed } from "../src/lib/half-life-count-check-calc";
const a = computeHlcCount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeHlcElapsed({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).halfLifeCount - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((a as any).halfLifeCount));
assert.ok(Math.abs((b as any).elapsedHours - (24)) < 1e-9 * Math.max(1, Math.abs(24)), String((b as any).elapsedHours));
assert.ok(!computeHlcCount({ elapsedHours: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeHlcCount({ elapsedHours: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeHlcCount({ halfLifeHours: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeHlcElapsed({ halfLifeCount: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeHlcCount({ elapsedHours: 0 }) as any).halfLifeCount, 0, "zero elapsed time gives zero half-lives");
assert.ok(!computeHlcElapsed({ halfLifeCount: 1000000, halfLifeHours: 2 }).ok, "implied elapsed time above range rejected");
assert.equal((a as any).tableData.rows[0][1], String(Number((4).toPrecision(6))), "sig-fig display pin");
console.log("ok   half-life-count-check-calc tests passed");
