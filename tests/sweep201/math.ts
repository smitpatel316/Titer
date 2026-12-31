// Sweep 201 pins (Batch 219 math): OR/RR log-form overflow,
// stock/solute ordering, integer counts, CI small-n warning,
// harm-direction NNH, Devine/Mifflin constants. UNRUN at sweep
// time; drain gates FAIL-on-base/PASS.
import assert from "node:assert/strict";
import { computeOrrOr, computeOrrRisk } from "../../src/lib/odds-ratio-2x2-check-calc";
import { computeStkVolume } from "../../src/lib/stock-solution-dilution-check-calc";
import { computeSmmMolarity } from "../../src/lib/solute-molarity-mass-check-calc";
import { computeCimCi } from "../../src/lib/confidence-interval-mean-check-calc";
import { computePlvPooled } from "../../src/lib/pooled-variance-check-calc";
import { computeAgcCfu } from "../../src/lib/agar-plate-colony-count-check-calc";
import { computeRdnRd } from "../../src/lib/risk-difference-nnt-check-calc";
import { computeIbwDevine, computeIbwAdjusted } from "../../src/lib/ideal-body-weight-check-calc";
import { computeBmrMifflin } from "../../src/lib/basal-metabolic-rate-check-calc";
import { computePcfChange } from "../../src/lib/percent-change-fold-check-calc";

const or = computeOrrOr({ a: 1000000000000, b: 1, c: 1000000000000, d: 1 });
assert.ok(or.ok && or.oddsRatio === 1, "representable OR=1 survives extreme cells");
assert.equal(computeOrrOr({ a: 30.5, b: 70, c: 20, d: 80 }).ok, false, "fractional cell rejected");
const stk = computeStkVolume({ stockConc: 1000000000000, targetConc: 1000000000000, targetVolumeMl: 1000000 });
assert.ok(stk.ok && stk.stockVolumeMl === 1000000 && stk.diluentMl === 0, "stock volume representable at bounds");
const smm = computeSmmMolarity({ massG: 1e-300, molecularWeight: 1e-200, volumeL: 1e-200 });
assert.ok(smm.ok && Math.abs(smm.molarityMolL / 1e100 - 1) < 1e-9, "molarity survives mw*volume underflow");
const ci = computeCimCi({ mean: 100, sd: 15, n: 4, zValue: 1.96 });
assert.ok(ci.ok && ci.warning !== null && /t-based/.test(ci.warning), "small-n CI warns");
assert.equal(computeCimCi({ mean: 100, sd: 15, n: 1, zValue: 1.96 }).ok, false, "n=1 sample SD undefined");
assert.equal(computeCimCi({ mean: 100, sd: 15, n: 36.5, zValue: 1.96 }).ok, false, "fractional n rejected");
const plv = computePlvPooled({ sd1: 0, n1: 30, sd2: 0, n2: 30 });
assert.ok(plv.ok && plv.pooledSd === 0, "zero SDs pool to zero");
assert.equal(computeAgcCfu({ colonies: 85.5, dilutionFactor: 10000, volumeMl: 0.1 }).ok, false, "fractional colonies rejected");
const agc0 = computeAgcCfu({ colonies: 0, dilutionFactor: 10000, volumeMl: 0.1 });
assert.ok(agc0.ok && JSON.stringify(agc0.tableData).includes("detection limit"), "zero colonies is a detection limit");
const harm = computeRdnRd({ controlPct: 10, treatmentPct: 20 });
assert.ok(harm.ok && harm.nnt === 10 && /harm/.test(harm.direction), "treatment worse gives NNH, not an error");
const equal = computeRdnRd({ controlPct: 10, treatmentPct: 10 });
assert.ok(equal.ok && equal.nnt === null, "equal rates: no finite NNT");
const nnt = computeRdnRd({ controlPct: 20, treatmentPct: 12 });
assert.ok(nnt.ok && nnt.nnt === 12.5 && nnt.nntRoundedUp === 13, "NNT rounded up to whole people");
assert.equal(computeIbwDevine({ heightCm: 175, baseKg: 40 }).ok, false, "non-Devine base rejected");
assert.equal(computeIbwDevine({ heightCm: 100, baseKg: 45.5 }).ok, false, "negative Devine IBW rejected");
const adj = computeIbwAdjusted({ actualKg: 40, idealKg: 70 });
assert.ok(adj.ok && adj.warning !== null, "adjusted BW below ideal warns");
assert.equal(computeBmrMifflin({ weightKg: 70, heightCm: 175, ageYears: 30, sexConstant: 0 }).ok, false, "non-Mifflin sex constant rejected");
const pcf = computePcfChange({ baseline: 1e-300, followUp: 179900000 });
assert.ok(pcf.ok && JSON.stringify(pcf.tableData).includes(">1.79e308") && !JSON.stringify(pcf.tableData).includes(">1.8e308"), "sentinel >1.79e308 true, >1.8e308 would be false at 1.799e308");
// CR #1031 regressions.
const rr = computeOrrRisk({ a: 1000000000000, b: 1, c: 1, d: 1000000000000 });
assert.ok(rr.ok && rr.riskRatio !== null && Math.abs(rr.riskRatio / 1e12 - 1) < 1e-6, "representable RR survives extreme cells");
assert.ok(agc0.ok && /below detection limit/.test(agc0.note), "zero-colony note is a result field for the dialog");
const ciNarrow = computeCimCi({ mean: 10000, sd: 0.01, n: 36, zValue: 1.96 });
assert.ok(ciNarrow.ok && ciNarrow.tableData.rows[0][1] !== ciNarrow.tableData.rows[1][1], "narrow CI endpoints do not collapse in table");
const adjEq = computeIbwAdjusted({ actualKg: 70, idealKg: 70 });
assert.ok(adjEq.ok && adjEq.warning !== null && !/exceeds actual/.test(adjEq.warning), "equal weights warning does not claim exceeds");
const nntDec = computeRdnRd({ controlPct: 20, treatmentPct: 19.8 });
assert.ok(nntDec.ok && nntDec.nntRoundedUp === 500, "decimal-rate NNT rounds to 500, not 501");
const nntHarmDec = computeRdnRd({ controlPct: 19.8, treatmentPct: 20 });
assert.ok(nntHarmDec.ok && nntHarmDec.nntRoundedUp === 500 && /harm/.test(nntHarmDec.direction), "decimal-rate NNH rounds to 500");
const smmBig = computeSmmMolarity({ massG: 1e12, molecularWeight: 1e-300, volumeL: 1e6 });
assert.ok(smmBig.ok && Math.abs(smmBig.molarityMolL / 1e306 - 1) < 1e-9, "molarity survives mass/mw overflow order");
const smmTiny = computeSmmMolarity({ massG: 1e-320, molecularWeight: 1e7, volumeL: 1e-320 });
assert.ok(smmTiny.ok && Math.abs(smmTiny.molarityMolL / 1e-7 - 1) < 1e-6, "molarity survives mass/mw underflow order");
const stkTiny = computeStkVolume({ stockConc: 1e6, targetConc: 1e-320, targetVolumeMl: 1e6 });
assert.ok(stkTiny.ok && stkTiny.stockVolumeMl > 0 && Math.abs(stkTiny.stockVolumeMl / 1e-320 - 1) < 1e-6, "stock volume survives ratio underflow");
console.log("sweep201 math pins ok");
