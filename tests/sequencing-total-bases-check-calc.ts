// Batch 227 targeted pins: sequencing-total-bases-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeStbTotal, computeStbCount } from "../src/lib/sequencing-total-bases-check-calc";
const a = computeStbTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeStbCount({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalBases - (150000000)) < 1e-9 * Math.max(1, Math.abs(150000000)), String((a as any).totalBases));
assert.ok(Math.abs((b as any).readCount - (1000000)) < 1e-9 * Math.max(1, Math.abs(1000000)), String((b as any).readCount));
assert.ok(!computeStbTotal({ readCount: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeStbTotal({ readCount: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeStbTotal({ readCount: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeStbCount({ totalBases: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeStbTotal({ readCount: 0 }) as any).totalBases, 0, "zero reads gives zero bases");
assert.equal((computeStbCount({ totalBases: 0 }) as any).readCount, 0, "zero bases gives zero reads");
assert.ok(!computeStbCount({ totalBases: 100, readLengthBp: 150 }).ok, "non-whole read count rejected");
assert.equal((computeStbCount({ totalBases: (a as any).totalBases, readLengthBp: 150 }) as any).readCount, 1000000, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "150000000", "whole total bases display exactly");
assert.equal((a as any).tableData.rows[0][1], "150000000", "display pin");
console.log("ok   sequencing-total-bases-check-calc tests passed");
