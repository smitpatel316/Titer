// Batch 224 targeted pins: bioavailability-percent-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computeBavPercent, computeBavOralAuc } from "../src/lib/bioavailability-percent-check-calc";
const a = computeBavPercent({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBavOralAuc({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).percent - (80)) < 1e-9 * Math.max(1, Math.abs(80)), String((a as any).percent));
assert.ok(Math.abs((b as any).oralAuc - (80)) < 1e-9 * Math.max(1, Math.abs(80)), String((b as any).oralAuc));
assert.ok(!computeBavPercent({ oralAuc: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBavPercent({ oralAuc: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBavPercent({ intravenousAuc: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeBavOralAuc({ percent: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeBavPercent({ oralAuc: 0 }) as any).percent, 0, "zero oral AUC allowed");
assert.equal((computeBavOralAuc({ percent: 0 }) as any).oralAuc, 0, "zero percent allowed");
console.log("ok   bioavailability-percent-check-calc tests passed");
