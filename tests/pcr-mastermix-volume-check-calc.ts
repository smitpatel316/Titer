// Batch 220 targeted pins: pcr-mastermix-volume-check defaults, value, guards, overflow.
import assert from "node:assert/strict";
import { computePmvTotal, computePmvReactions } from "../src/lib/pcr-mastermix-volume-check-calc";
const a = computePmvTotal({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePmvReactions({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).totalVolumeUl - (528)) < 1e-9, String((a as any).totalVolumeUl));
assert.ok(Math.abs((b as any).reactions - (24)) < 1e-9, String((b as any).reactions));
assert.ok(!computePmvTotal({ reactions: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePmvTotal({ reactions: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePmvTotal({ reactions: -1 } as never).ok, "invalid bound rejected");
assert.ok(!computePmvReactions({ volumePerReactionUl: 0 } as never).ok, "second-mode invalid bound rejected");
console.log("ok   pcr-mastermix-volume-check-calc tests passed");
