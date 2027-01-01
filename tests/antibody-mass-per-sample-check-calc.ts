// Batch 226 targeted pins: antibody-mass-per-sample-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeAmsMass, computeAmsVolume } from "../src/lib/antibody-mass-per-sample-check-calc";
const a = computeAmsMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAmsVolume({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).antibodyMassUg - (10)) < 1e-9 * Math.max(1, Math.abs(10)), String((a as any).antibodyMassUg));
assert.ok(Math.abs((b as any).sampleVolumeMl - (0.5)) < 1e-9 * Math.max(1, Math.abs(0.5)), String((b as any).sampleVolumeMl));
assert.ok(!computeAmsMass({ antibodyConcentrationUgPerMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAmsMass({ antibodyConcentrationUgPerMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAmsMass({ antibodyConcentrationUgPerMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeAmsVolume({ antibodyMassUg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeAmsMass({ sampleVolumeMl: 0 }) as any).antibodyMassUg, 0, "zero sample volume gives zero antibody mass");
assert.equal((computeAmsVolume({ antibodyMassUg: 0 }) as any).sampleVolumeMl, 0, "zero antibody mass gives zero sample volume");
assert.equal((computeAmsVolume({ antibodyMassUg: (a as any).antibodyMassUg, antibodyConcentrationUgPerMl: 20 }) as any).sampleVolumeMl, 0.5, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "10", "display pin");
console.log("ok   antibody-mass-per-sample-check-calc tests passed");
