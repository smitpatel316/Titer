/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDeliveredLungDose, computeMmadGsdFpf, computePulmonarySystemicRatio } from "../src/lib/inhalation-lung-deposition-calc";

const f = computeMmadGsdFpf({ mmadUm: 3.2, gsd: 2.0 });
assert.equal(f.ok, true);
if (f.ok) assert.ok(f.fpfLt5Pct > 65 && f.fpfLt5Pct < 85 && f.d10Um < f.d50Um && f.d50Um < f.d90Um);
const d = computeDeliveredLungDose({ emittedDoseUg: 200, fpfPct: 65, bodyWeightKg: 70 });
assert.equal(d.ok && d.fineParticleDoseUg === 130, true);
const p = computePulmonarySystemicRatio({ aucLung: 500, aucPlasma: 25, fuLung: 0.2, fuPlasma: 0.1 });
assert.equal(p.ok && p.kpTotal === 20 && p.kpUuLung === 40, true);
assert.equal(computeMmadGsdFpf({ mmadUm: 3, gsd: 1 }).ok, false);
console.log("1/1 inhalation-lung-deposition-calc tests passed.");
