// Batch 225 targeted pins: plasmid-mass-per-reaction-check defaults, values, guards, overflow, zero/inverse-domain.
import assert from "node:assert/strict";
import { computePmaPerReaction, computePmaTotal } from "../src/lib/plasmid-mass-per-reaction-check-calc";
const a = computePmaPerReaction({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computePmaTotal({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).plasmidNgPerReaction - (50)) < 1e-9 * Math.max(1, Math.abs(50)), String((a as any).plasmidNgPerReaction));
assert.ok(Math.abs((b as any).totalPlasmidNg - (500)) < 1e-9 * Math.max(1, Math.abs(500)), String((b as any).totalPlasmidNg));
assert.ok(!computePmaPerReaction({ totalPlasmidNg: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computePmaPerReaction({ totalPlasmidNg: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computePmaPerReaction({ reactionCount: 0 } as never).ok, "invalid bound rejected");
assert.ok(!computePmaTotal({ plasmidNgPerReaction: -1 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computePmaPerReaction({ totalPlasmidNg: 0 }) as any).plasmidNgPerReaction, 0, "zero plasmid mass allowed");
assert.ok(!computePmaTotal({ reactionCount: 0 }).ok, "zero reactions rejected in inverse mode too");
assert.equal((a as any).tableData.rows[0][1], String(Number((50).toPrecision(6))), "sig-fig display pin");
console.log("ok   plasmid-mass-per-reaction-check-calc tests passed");
