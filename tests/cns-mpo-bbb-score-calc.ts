import assert from "node:assert/strict";
import { computeBbbEffluxErRisk, computeBrainKpuuUnbound, computePfizerCnsMpo } from "../src/lib/cns-mpo-bbb-score-calc";

const m = computePfizerCnsMpo({ clogP: 2.5, clogD: 1.8, mw: 350, tpsa: 65, hbd: 0, pKa: 7.5 });
assert.ok(m.ok && Math.abs(m.score - 6) < 1e-6);
const k = computeBrainKpuuUnbound({ cBrain: 120, cPlasma: 100, fuBrain: 0.08, fuPlasma: 0.16 });
assert.ok(k.ok && Math.abs(k.kpuuBrain - 0.6) < 1e-6);
const e = computeBbbEffluxErRisk({ pappBToA: 18, pappAToB: 10 });
assert.ok(e.ok && Math.abs(e.effluxRatio - 1.8) < 1e-6 && e.riskBand === "LOW");
assert.ok(!computePfizerCnsMpo({ clogP: 2, clogD: 2, mw: -10, tpsa: 60, hbd: 1, pKa: 7 }).ok);
console.log("1/1 cns-mpo-bbb-score-calc tests passed.");
