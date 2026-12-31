// Sweep 197 Lane B (Batches 191-197) regression pins. UNRUN at authoring.
import assert from "node:assert/strict";
import { computeMolinariEvenness } from "../../src/stats/column/molinari-evenness-calc";
import { computeWilliamsBeta } from "../../src/stats/column/williams-beta-turn";
import { computeKvalsethEvenness } from "../../src/stats/column/kvalseth-evenness-calc";
import { computeLennonBetaSim } from "../../src/stats/column/lennon-beta-sim";
import { computeBaselgaBeta } from "../../src/stats/column/baselga-beta-nes";
import { computeRoutledgeBeta } from "../../src/stats/column/routledge-beta-div";
import { computePiankaOverlap } from "../../src/stats/column/pianka-niche-overlap";
import { computeSchoenerOverlap } from "../../src/stats/column/schoener-niche-overlap";
import { computeRenkonenSim } from "../../src/stats/column/renkonen-percent-sim";
import { computeSteinhausSim } from "../../src/stats/column/steinhaus-sim-calc";
import { computeRuzickaSim } from "../../src/stats/column/ruzicka-sim-calc";
import { computePattenEvenness } from "../../src/stats/column/patten-evenness-calc";
import { computeChordDistance } from "../../src/stats/column/chord-distance-calc";
import { computeLefaCourseUnits } from "../../src/lib/lefamulin-pk-dosing-calc";
import { computeDelaAlbuminGate, computeDelaCourseTabs, computeDelaRegimen } from "../../src/lib/delamanid-pk-dosing-calc";
import { computeClofaCourseCaps } from "../../src/lib/clofazimine-pk-dosing-calc";
import { computeM6amCapRatio } from "../../src/lib/m6am-seq-calc";
import { computeF5uEnrichRatio } from "../../src/lib/f5u-seq-calc";

// Molinari: calibration branch switches at sqrt(1/2), not 0.5 (F~0.56 here).
const mol = computeMolinariEvenness({ abundances: [1, 2, 10] });
assert.equal(mol.ok, true);
assert.ok(mol.f21 > 0.5 && mol.f21 < Math.SQRT1_2);
assert.ok(Math.abs(mol.g21 - mol.f21 ** 3) < 1e-12);
// Scale invariance at 1e308.
const molBig = computeMolinariEvenness({ abundances: [1e308, 1e308] });
assert.equal(molBig.ok, true); assert.ok(Math.abs(molBig.g21 - 1) < 1e-12);
const kvBig = computeKvalsethEvenness({ abundances: [1e308, 1e308] });
assert.equal(kvBig.ok, true); assert.ok(Math.abs(kvBig.eK - 1) < 1e-12);

// Williams complementarity: identical sites -> 0 (was -10); example unchanged.
const wilId = computeWilliamsBeta({ gamma: 10, siteAlphas: [10, 10, 10] });
assert.equal(wilId.ok, true); assert.equal(wilId.betaGl, 0);
const wilEx = computeWilliamsBeta({ gamma: 24, siteAlphas: [10, 12, 14] });
assert.equal(wilEx.ok, true); assert.equal(wilEx.betaGl, 12);

// Scale invariance / no fabricated zeros at 1e308.
const len = computeLennonBetaSim({ aShared: 1e308, bUnique: 1e308, cUnique: 1e308 });
assert.equal(len.ok, true); assert.ok(Math.abs(len.betaSim - 0.5) < 1e-12);
const bas = computeBaselgaBeta({ aShared: 1e308, bUnique: 1e308, cUnique: 1e308 });
assert.equal(bas.ok, true); assert.ok(Math.abs(bas.betaSor - 0.5) < 1e-12);
assert.ok(Math.abs(bas.betaSim - 0.5) < 1e-12); assert.ok(Math.abs(bas.betaNes) < 1e-12);
const rou = computeRoutledgeBeta({ totalSpeciesS: 1e150, overlapPairsR: 0 });
assert.equal(rou.ok, true); assert.ok(Math.abs(rou.betaR / 1e150 - 1) < 1e-9);
assert.equal(computeRoutledgeBeta({ totalSpeciesS: 1e200, overlapPairsR: 0 }).ok, false);
const pia = computePiankaOverlap({ groupA: [1e308, 1e308], groupB: [1e308, 0] });
assert.equal(pia.ok, true); assert.ok(Math.abs(pia.overlapOjk - Math.SQRT1_2) < 1e-12);
const sch = computeSchoenerOverlap({ groupA: [1e308, 1e308], groupB: [1e308, 0] });
assert.equal(sch.ok, true); assert.ok(Math.abs(sch.overlapD - 0.5) < 1e-12);
const ren = computeRenkonenSim({ groupA: [1e308, 1e308], groupB: [1e308, 0] });
assert.equal(ren.ok, true); assert.ok(Math.abs(ren.percentSim - 50) < 1e-9);
const ste = computeSteinhausSim({ groupA: [1e308, 1e308], groupB: [1e308, 1e308] });
assert.equal(ste.ok, true); assert.ok(Math.abs(ste.similarity - 1) < 1e-12);
const ruz = computeRuzickaSim({ groupA: [1e308, 1e308], groupB: [1e308, 0] });
assert.equal(ruz.ok, true); assert.ok(Math.abs(ruz.similarity - 0.5) < 1e-12);
const pat = computePattenEvenness({ counts: [1e308, 1e308] });
assert.equal(pat.ok, true); assert.ok(Math.abs(pat.evenness - 1) < 1e-9);
const cho = computeChordDistance({ groupA: [1e308, 1e308], groupB: [1e308, 0] });
assert.equal(cho.ok, true); assert.ok(Math.abs(cho.cosineSim - Math.SQRT1_2) < 1e-12);

// Lefamulin: enum typo fails loudly; PO units refused in Child-Pugh C.
assert.equal(computeLefaCourseUnits({ days: 5, route: "po_typo" as never }).ok, false);
assert.equal(computeLefaCourseUnits({ days: 5, route: "po_cabp", childPughC: true }).ok, false);
const lefaIvC = computeLefaCourseUnits({ days: 5, route: "iv_cabp", childPughC: true });
assert.equal(lefaIvC.ok, true); assert.equal(lefaIvC.units, 5);

// Delamanid: 20-<30 kg is 50 mg AM + 25 mg PM (75 mg/day); 10-<20 kg band exists.
const dela20 = computeDelaRegimen({ band: "pediatric_20_30kg" });
assert.equal(dela20.ok, true); assert.equal(dela20.morningMg, 50);
assert.equal(dela20.eveningMg, 25); assert.equal(dela20.dailyMg, 75);
const dela10 = computeDelaRegimen({ band: "pediatric_10_20kg" });
assert.equal(dela10.ok, true); assert.equal(dela10.dailyMg, 50);
const delaTabs = computeDelaCourseTabs({ weeks: 24, band: "pediatric_20_30kg" });
assert.equal(delaTabs.ok, true); assert.equal(delaTabs.tablets50, 252);
assert.equal(computeDelaCourseTabs({ weeks: 24, band: "pediatric_typo" as never }).ok, false);
const alb = computeDelaAlbuminGate({ albuminGdL: 2.5 });
assert.equal(alb.ok, true); assert.ok(alb.status.startsWith("CONTRAINDICATED"));

// Clofazimine: cap, no fractional capsules, leprosy supervised dose counted.
assert.equal(computeClofaCourseCaps({ days: 30, dailyMg: 10000 }).ok, false);
assert.equal(computeClofaCourseCaps({ days: 1, dailyMg: 75 }).ok, false);
assert.equal(computeClofaCourseCaps({ days: 30, dailyMg: 200, indication: "mdr_tb" }).ok, false);
assert.equal(computeClofaCourseCaps({ days: 28, dailyMg: 50, indication: "leprosy" }).ok, true);
const cloLep = computeClofaCourseCaps({ days: 28, dailyMg: 50, indication: "leprosy" });
assert.equal(cloLep.ok, true); assert.equal(cloLep.capsules50, 33);
assert.equal(computeClofaCourseCaps({ days: 30, indication: "typo" as never }).ok, false);

// Ratio overflow/underflow fails loudly instead of fabricating 0/Infinity.
assert.equal(computeM6amCapRatio({ ftoSignal: 1e308, mockSignal: 1e-308 }).ok, false);
assert.equal(computeM6amCapRatio({ ftoSignal: 1e-308, mockSignal: 1e308 }).ok, false);
assert.equal(computeF5uEnrichRatio({ ipSignal: 1e308, inputSignal: 1e-308 }).ok, false);
assert.equal(computeF5uEnrichRatio({ ipSignal: 1e-308, inputSignal: 1e308 }).ok, false);

console.log("ok   sweep197 b191-197 pins passed");
