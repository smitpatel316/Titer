// Batch 220 targeted pins: centrifuge-rcf-rpm-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeCrcRcf, computeCrcRpm } from "../src/lib/centrifuge-rcf-rpm-check-calc";
const a = computeCrcRcf({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCrcRpm({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).rcfG - (1006.2)) < 1e-9, String((a as any).rcfG));
assert.ok(Math.abs((b as any).rpm - (3000)) < 1e-9, String((b as any).rpm));
assert.ok(!computeCrcRcf({ radiusCm: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCrcRcf({ radiusCm: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCrcRcf({ radiusCm: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeCrcRpm({ radiusCm: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   centrifuge-rcf-rpm-check-calc tests passed");
