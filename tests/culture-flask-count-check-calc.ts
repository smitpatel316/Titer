// Batch 226 targeted pins: culture-flask-count-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeCfcCount, computeCfcTotal } from "../src/lib/culture-flask-count-check-calc";
const a = computeCfcCount({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeCfcTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).flaskCount - (4)) < 1e-9 * Math.max(1, Math.abs(4)), String((a as any).flaskCount));
assert.ok(Math.abs((b as any).totalMediaMl - (2000)) < 1e-9 * Math.max(1, Math.abs(2000)), String((b as any).totalMediaMl));
assert.ok(!computeCfcCount({ totalMediaMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeCfcCount({ totalMediaMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeCfcCount({ totalMediaMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeCfcTotal({ flaskCount: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeCfcCount({ totalMediaMl: 0 }) as any).flaskCount, 0, "zero total media gives zero flasks");
assert.ok(!computeCfcCount({ totalMediaMl: 1000, mediaPerFlaskMl: 300 }).ok, "fractional flask count rejected");
const exact = computeCfcCount({ totalMediaMl: 1234567, mediaPerFlaskMl: 1 }) as any; assert.ok(exact.ok && exact.tableData.rows[0][1] === "1234567", "whole flask count displays exactly");
const scaled = computeCfcCount({ totalMediaMl: 995902842.501, mediaPerFlaskMl: 99.981 }) as any; assert.ok(scaled.ok && scaled.flaskCount === 9960921, "scale-aware whole-count tolerance");
assert.equal((computeCfcTotal({ flaskCount: (a as any).flaskCount, mediaPerFlaskMl: 500 }) as any).totalMediaMl, 2000, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "4", "display pin");
console.log("ok   culture-flask-count-check-calc tests passed");
