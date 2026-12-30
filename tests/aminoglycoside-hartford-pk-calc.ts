import assert from "node:assert/strict";
import {
  computeAminoglycosideKeVd,
  computeHartfordDoseInterval,
  computePeakTroughPredict,
} from "../src/lib/aminoglycoside-hartford-pk-calc";

const hf = computeHartfordDoseInterval({ weightKg: 70, crclMlMin: 80 });
assert.ok(hf.ok && hf.doseMg === 490 && hf.intervalHr === 24);
assert.ok(!computeHartfordDoseInterval({ weightKg: 70, crclMlMin: 15 }).ok);

const kv = computeAminoglycosideKeVd({ c1MgL: 20, c2MgL: 5, deltaTHr: 6, doseMg: 490, tInfHr: 0.5 });
assert.ok(kv.ok && Math.abs(kv.halfLifeHr - 3) < 1e-4 && kv.vdL > 15 && kv.vdL < 35);

const pt = computePeakTroughPredict({ doseMg: 490, vdL: 23, kePerHr: 0.23, tauHr: 24, tInfHr: 0.5 });
assert.ok(pt.ok && pt.cPeakMgL > 15 && pt.cTroughMgL < 1);
console.log("1/1 aminoglycoside-hartford-pk-calc tests passed.");
