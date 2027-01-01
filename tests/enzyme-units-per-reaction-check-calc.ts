// Batch 226 targeted pins: enzyme-units-per-reaction-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeEurUnits, computeEurActivity } from "../src/lib/enzyme-units-per-reaction-check-calc";
const a = computeEurUnits({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeEurActivity({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).enzymeUnits - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((a as any).enzymeUnits));
assert.ok(Math.abs((b as any).enzymeActivityUnitsPerUl - (5)) < 1e-9 * Math.max(1, Math.abs(5)), String((b as any).enzymeActivityUnitsPerUl));
assert.ok(!computeEurUnits({ enzymeActivityUnitsPerUl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeEurUnits({ enzymeActivityUnitsPerUl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeEurUnits({ enzymeActivityUnitsPerUl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeEurActivity({ enzymeUnits: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeEurUnits({ enzymeActivityUnitsPerUl: 0 }) as any).enzymeUnits, 0, "zero activity gives zero units");
assert.equal((computeEurActivity({ enzymeUnits: 0 }) as any).enzymeActivityUnitsPerUl, 0, "zero units gives zero activity");
assert.equal((computeEurActivity({ enzymeUnits: (a as any).enzymeUnits, enzymeVolumeUl: 2 }) as any).enzymeActivityUnitsPerUl, 5, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "10", "display pin");
console.log("ok   enzyme-units-per-reaction-check-calc tests passed");
