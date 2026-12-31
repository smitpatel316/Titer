// Batch 221 targeted pins: dna-amount-pmol-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computeDapPmol, computeDapNg } from "../src/lib/dna-amount-pmol-check-calc";
const a = computeDapPmol({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeDapNg({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).amountPmol - (0.15384615384615385)) < 1e-9 * Math.max(1, Math.abs(0.15384615384615385)), String((a as any).amountPmol));
assert.ok(Math.abs((b as any).massNg - (97.5)) < 1e-9 * Math.max(1, Math.abs(97.5)), String((b as any).massNg));
assert.ok(!computeDapPmol({ lengthBp: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeDapPmol({ lengthBp: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeDapPmol({ lengthBp: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computeDapNg({ lengthBp: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   dna-amount-pmol-check-calc tests passed");
