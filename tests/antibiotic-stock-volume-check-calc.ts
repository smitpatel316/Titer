// Batch 221 targeted pins: antibiotic-stock-volume-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeAsvVolume, computeAsvConc } from "../src/lib/antibiotic-stock-volume-check-calc";
const a = computeAsvVolume({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeAsvConc({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).stockVolumeUl - (1000.0)) < 1e-9 * Math.max(1, Math.abs(1000.0)), String((a as any).stockVolumeUl));
assert.ok(Math.abs((b as any).targetUgPerMl - (100.0)) < 1e-9 * Math.max(1, Math.abs(100.0)), String((b as any).targetUgPerMl));
assert.ok(!computeAsvVolume({ stockMgPerMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeAsvVolume({ stockMgPerMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeAsvVolume({ stockMgPerMl: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeAsvConc({ finalVolumeMl: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   antibiotic-stock-volume-check-calc tests passed");
