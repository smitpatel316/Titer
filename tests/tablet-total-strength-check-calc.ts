// Batch 227 targeted pins: tablet-total-strength-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeTtsTotal, computeTtsCount } from "../src/lib/tablet-total-strength-check-calc";
const a = computeTtsTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeTtsCount({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalStrengthMg - (15000)) < 1e-9 * Math.max(1, Math.abs(15000)), String((a as any).totalStrengthMg));
assert.ok(Math.abs((b as any).tabletCount - (30)) < 1e-9 * Math.max(1, Math.abs(30)), String((b as any).tabletCount));
assert.ok(!computeTtsTotal({ tabletCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeTtsTotal({ tabletCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeTtsTotal({ tabletCount: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeTtsCount({ totalStrengthMg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeTtsTotal({ tabletCount: 0 }) as any).totalStrengthMg, 0, "zero tablets gives zero total strength");
assert.equal((computeTtsCount({ totalStrengthMg: 0 }) as any).tabletCount, 0, "zero total strength gives zero tablets");
assert.ok(!computeTtsCount({ totalStrengthMg: 15100, strengthPerTabletMg: 500 }).ok, "non-whole tablet count rejected");
assert.equal((computeTtsCount({ totalStrengthMg: (a as any).totalStrengthMg, strengthPerTabletMg: 500 }) as any).tabletCount, 30, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "15000", "display pin");
console.log("ok   tablet-total-strength-check-calc tests passed");
