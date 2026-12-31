// Batch 220 targeted pins: corrected-sodium-glucose-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCsnCorrected, computeCsnGlucose } from "../src/lib/corrected-sodium-glucose-check-calc";
const a = computeCsnCorrected({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCsnGlucose({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).correctedSodiumMeqL - (134.8)) < 1e-9, String((a as any).correctedSodiumMeqL));
assert.ok(Math.abs((b as any).glucoseMgDl - (400)) < 1e-9, String((b as any).glucoseMgDl));
assert.ok(!computeCsnCorrected({ glucoseMgDl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCsnCorrected({ glucoseMgDl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(computeCsnCorrected({ glucoseMgDl: 50 } as never).ok, "glucose below 100: no correction (sweep202)");
assert.ok(!computeCsnGlucose({ correctedSodiumMeqL: 120 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   corrected-sodium-glucose-check-calc tests passed");
