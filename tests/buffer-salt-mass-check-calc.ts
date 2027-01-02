// Batch 227 targeted pins: buffer-salt-mass-check defaults, values, guards, overflow, zero/paired inverse-domain, whole-count exact display where applicable.
import assert from "node:assert/strict";
import { computeBsmMass, computeBsmVolume } from "../src/lib/buffer-salt-mass-check-calc";
const a = computeBsmMass({}); assert.ok(a.ok); assert.equal((a as any).tableData.columns.length, 2);
const b = computeBsmVolume({}); assert.ok(b.ok); assert.equal((b as any).tableData.columns.length, 2);
assert.ok(Math.abs((a as any).saltMassMg - (5000)) < 1e-9 * Math.max(1, Math.abs(5000)), String((a as any).saltMassMg));
assert.ok(Math.abs((b as any).bufferVolumeMl - (100)) < 1e-9 * Math.max(1, Math.abs(100)), String((b as any).bufferVolumeMl));
assert.ok(!computeBsmMass({ saltConcentrationMgPerMl: Number.NaN } as never).ok, "non-finite rejected");
assert.ok(!computeBsmMass({ saltConcentrationMgPerMl: 1e308 } as never).ok, "overflow magnitude rejected");
assert.ok(!computeBsmMass({ saltConcentrationMgPerMl: -1000000000001 } as never).ok, "invalid bound rejected");
assert.ok(!computeBsmVolume({ saltMassMg: -1000000000001 } as never).ok, "second-mode invalid bound rejected");
assert.equal((computeBsmMass({ saltConcentrationMgPerMl: 0 }) as any).saltMassMg, 0, "zero concentration gives zero salt mass");
assert.equal((computeBsmVolume({ saltMassMg: 0 }) as any).bufferVolumeMl, 0, "zero salt mass gives zero buffer volume");
assert.ok(!computeBsmVolume({ saltConcentrationMgPerMl: 0 }).ok, "zero concentration cannot invert to a volume");
assert.equal((computeBsmVolume({ saltMassMg: (a as any).saltMassMg, saltConcentrationMgPerMl: 50 }) as any).bufferVolumeMl, 100, "paired inverse domain");
assert.equal((a as any).tableData.rows[0][1], "5000", "display pin");
console.log("ok   buffer-salt-mass-check-calc tests passed");
