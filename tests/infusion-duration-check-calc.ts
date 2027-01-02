// Batch 227 targeted pins: infusion-duration-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeIduDuration, computeIduTotal } from "../src/lib/infusion-duration-check-calc";
const a = computeIduDuration({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeIduTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).infusionDurationHours - (8)) < 1e-9 * Math.max(1, Math.abs(8)), String((a as any).infusionDurationHours));
assert.ok(Math.abs((b as any).totalInfusionMl - (1000)) < 1e-9 * Math.max(1, Math.abs(1000)), String((b as any).totalInfusionMl));
assert.ok(!computeIduDuration({ totalInfusionMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeIduDuration({ totalInfusionMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeIduDuration({ totalInfusionMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeIduTotal({ infusionDurationHours: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeIduDuration({ totalInfusionMl: 0 }) as any).infusionDurationHours, 0, "zero volume gives zero duration");
assert.equal((computeIduTotal({ infusionDurationHours: 0 }) as any).totalInfusionMl, 0, "zero duration gives zero volume");
assert.equal((computeIduTotal({ infusionDurationHours: (a as any).infusionDurationHours, infusionRateMlPerHour: 125 }) as any).totalInfusionMl, 1000, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "8", "display pin");
console.log("ok   infusion-duration-check-calc tests passed");
