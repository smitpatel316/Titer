// Batch 226 targeted pins: medication-course-days-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeMcdDays, computeMcdTablets } from "../src/lib/medication-course-days-check-calc";
const a = computeMcdDays({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeMcdTablets({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).courseDays - (42)) < 1e-9 * Math.max(1, Math.abs(42)), String((a as any).courseDays));
assert.ok(Math.abs((b as any).totalTabletCount - (84)) < 1e-9 * Math.max(1, Math.abs(84)), String((b as any).totalTabletCount));
assert.ok(!computeMcdDays({ totalTabletCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeMcdDays({ totalTabletCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeMcdDays({ totalTabletCount: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeMcdTablets({ courseDays: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeMcdDays({ totalTabletCount: 0 }) as any).courseDays, 0, "zero tablets gives zero course days");
assert.ok(!computeMcdDays({ totalTabletCount: 85 }).ok, "fractional course days rejected");
const exact = computeMcdDays({ totalTabletCount: 1234567, tabletsPerDay: 1 }) as any; assert.ok(exact.ok && exact.tableData.rows[0][1] === "1234567", "whole course days display exactly");
const exactTotal = computeMcdTablets({ courseDays: 1234567, tabletsPerDay: 1 }) as any; assert.ok(exactTotal.ok && exactTotal.tableData.rows[0][1] === "1234567", "whole tablet count displays exactly");
assert.equal((computeMcdTablets({ courseDays: (a as any).courseDays, tabletsPerDay: 2 }) as any).totalTabletCount, 84, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "42", "display pin");
console.log("ok   medication-course-days-check-calc tests passed");
