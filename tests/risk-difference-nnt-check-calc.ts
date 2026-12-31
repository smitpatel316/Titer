// Batch 219 targeted pins: risk-difference-nnt-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeRdnRd, computeRdnNnt } from "../src/lib/risk-difference-nnt-check-calc";
const a = computeRdnRd({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeRdnNnt({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).nnt - (10)) < 1e-9, String((a as any).nnt));
assert.ok(!computeRdnRd({ controlPct: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeRdnRd({ controlPct: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeRdnRd({ controlPct: -1 } as never).ok, "negative/zero-valid rejected");
console.log("ok   risk-difference-nnt-check-calc tests passed");
