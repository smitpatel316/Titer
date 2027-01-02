// Batch 227 targeted pins: bioavailability-absorbed-dose-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeBioAbsorbed, computeBioPercent } from "../src/lib/bioavailability-absorbed-dose-check-calc";
const a = computeBioAbsorbed({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBioPercent({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).absorbedDoseMg - (150)) < 1e-9 * Math.max(1, Math.abs(150)), String((a as any).absorbedDoseMg));
assert.ok(Math.abs((b as any).bioavailabilityPercent - (75)) < 1e-9 * Math.max(1, Math.abs(75)), String((b as any).bioavailabilityPercent));
assert.ok(!computeBioAbsorbed({ administeredDoseMg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBioAbsorbed({ administeredDoseMg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBioAbsorbed({ administeredDoseMg: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeBioPercent({ absorbedDoseMg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeBioAbsorbed({ bioavailabilityPercent: 0 }) as any).absorbedDoseMg, 0, "zero bioavailability gives zero absorbed dose");
assert.equal((computeBioPercent({ absorbedDoseMg: 0 }) as any).bioavailabilityPercent, 0, "zero absorbed dose gives zero percent");
assert.ok(!computeBioPercent({ absorbedDoseMg: 250, administeredDoseMg: 200 }).ok, "paired domain: absorbed above administered rejected");
const nearCap = computeBioPercent({ absorbedDoseMg: 999999.99999, administeredDoseMg: 1000000 }) as any; assert.ok(nearCap.ok && nearCap.tableData.rows[0][1] !== "100", "percent below 100 must not display as exactly 100");
assert.equal((computeBioPercent({ absorbedDoseMg: (a as any).absorbedDoseMg, administeredDoseMg: 200 }) as any).bioavailabilityPercent, 75, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "150", "display pin");
console.log("ok   bioavailability-absorbed-dose-check-calc tests passed");
