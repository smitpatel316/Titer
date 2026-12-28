/// <reference types="node" />
// Sweep 185 lane E pins — UNRUN (code-reading lane; gate must execute).
import assert from "node:assert/strict";
import { computeMabelRoDose } from "../../src/lib/first-in-human-mabel-calc";
import { computeResolvingStackingMix } from "../../src/lib/sdspage-gel-casting-calc";
import {
  computeFdaF1F2Similarity,
  computePeppasReleaseKinetics,
  parseDissolutionPairsText,
} from "../../src/lib/dissolution-f2-weibull-calc";
import { computePowerModelSmith, parseDoseAucText } from "../../src/lib/dose-proportionality-pk-calc";
import { computeNcaLinLog, parsePkTimeConcText } from "../../src/lib/pk-noncompartmental-mrt-calc";
import { computeHhPhSolubility } from "../../src/lib/pka-henderson-solubility-calc";
import { computeGgReactionMasterMix } from "../../src/lib/golden-gate-assembly-calc";
import { computeBigDyeDilution } from "../../src/lib/sanger-sequencing-prep-calc";
import { computeBloodPlasmaRb, computeRedFuDilution } from "../../src/lib/plasma-protein-binding-calc";
import { computeBiomarkerImaxShift, computeFreeDrugRo } from "../../src/lib/target-engagement-ro-pk-calc";
import { computeBiophaseKe0Lag } from "../../src/lib/pkpd-effect-compartment-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

check("MABEL: nM x kDa -> mg/L factor is 1e-3, not 1e-6 (1000x)", () => {
  const r = computeMabelRoDose({ targetRoPct: 10, kdNm: 1, mwKda: 150, vdMlKg: 50, bodyWeightKg: 70 });
  assert.ok(r.ok);
  if (r.ok) {
    // 0.111 nM x 150 kDa = 0.01667 mg/L; x 3.5 L = 0.05833 mg = 0.833 ug/kg
    assert.ok(near(r.targetConcMgL, 0.0166667, 1e-6), String(r.targetConcMgL));
    assert.ok(near(r.mabelDoseMg, 0.0583333, 1e-6), String(r.mabelDoseMg));
    assert.ok(near(r.mabelDoseUgKg, 0.833333, 1e-5), String(r.mabelDoseUgKg));
  }
});

check("SDS-PAGE: stacking Tris is 0.125 v/v of 1.0 M stock, not 0.25", () => {
  const r = computeResolvingStackingMix({ gelCount: 2, resolvingVolPerGelMl: 7.5, stackingVolPerGelMl: 2.5, resolvingPct: 12, stockAcrylamidePct: 30 });
  assert.ok(r.ok);
  if (r.ok) {
    assert.ok(near(r.stacking.trisMl, 0.625)); // 5 mL total x 0.125
    assert.ok(near(r.resolving.trisMl, 3.75)); // 15 mL x 0.25 (1.5 M stock)
  }
});

check("Peppas: fit uses only <=60% released points", () => {
  const r = computePeppasReleaseKinetics({ times: [1, 2, 4, 8, 12], pctReleased: [18, 26, 38, 56, 70] });
  assert.ok(r.ok);
  if (r.ok) assert.ok(near(r.exponentN, 0.54598, 1e-4), String(r.exponentN));
  assert.equal(computePeppasReleaseKinetics({ times: [1, 2, 4], pctReleased: [70, 80, 90] }).ok, false);
});

check("f2: >85% warning checks test profile too", () => {
  const r = computeFdaF1F2Similarity({ refPct: [20, 50, 80, 90], testPct: [20, 50, 86, 95] });
  assert.ok(r.ok && r.pointsOver85PctWarning);
});

check("parsers: mixed first row is not swallowed as header; empty cell errors", () => {
  assert.equal(parseDissolutionPairsText("10,abc\n20,25\n40,45\n60,65").ok, false);
  assert.equal(parseDissolutionPairsText("ref,test\n10,12\n20,25\n40,45").ok, true);
  assert.equal(parseDissolutionPairsText("10,,20\n20,25\n40,45").ok, false);
  assert.equal(parseDoseAucText("10,abc\n30,300\n100,1000").ok, false);
  assert.equal(parsePkTimeConcText("0,abc\n1,75\n2,56\n4,32").ok, false);
  assert.equal(parsePkTimeConcText("time,conc\n0,100\n1,75\n2,56").ok, true);
});

check("dose proportionality: 90% CI uses exact t0.95 (df=5 -> 2.015)", () => {
  // 7 points, df=5; construct noisy data so CI width is visible.
  const r = computePowerModelSmith({
    doses: [10, 20, 40, 80, 160, 320, 640],
    aucs: [110, 190, 430, 760, 1700, 3000, 6600],
  });
  assert.ok(r.ok);
  if (r.ok) {
    // Independently computed: beta=0.98806, SE=0.019370, t0.95,5=2.015
    assert.ok(near(r.beta, 0.98806, 1e-4), String(r.beta));
    assert.ok(near(r.ci90Lo, 0.94902, 1e-4), String(r.ci90Lo));
    assert.ok(near(r.ci90Hi, 1.02709, 1e-4), String(r.ci90Hi));
  }
});

check("NCA: IV bolus first sample at t=1 back-extrapolates C0 (AUCinf exact)", () => {
  // Mono-exponential C=100*exp(-ln2 t): AUCinf = 100/ln2 = 144.27
  const r = computeNcaLinLog({
    points: [
      { time: 1, conc: 50 },
      { time: 2, conc: 25 },
      { time: 4, conc: 6.25 },
      { time: 8, conc: 0.390625 },
    ],
    dose: 100,
    route: "iv-bolus",
    terminalPoints: 3,
  });
  assert.ok(r.ok);
  if (r.ok) assert.ok(near(r.aucInf, 144.2695, 0.01), String(r.aucInf));
});

check("NCA: extravascular first sample adds 0->t1 segment from C=0", () => {
  const withSeg = computeNcaLinLog({
    points: [
      { time: 0.5, conc: 10 },
      { time: 1, conc: 20 },
      { time: 2, conc: 10 },
      { time: 4, conc: 5 },
      { time: 8, conc: 2.5 },
    ],
    dose: 100,
    route: "extravascular",
    terminalPoints: 3,
  });
  assert.ok(withSeg.ok);
  if (withSeg.ok) assert.ok(withSeg.aucLast > 2.5); // includes 0.5*10*0.5=2.5 head segment plus body
});

check("NCA: terminalPoints NaN / non-integer / out of range rejected", () => {
  const pts = [
    { time: 0, conc: 100 },
    { time: 1, conc: 75 },
    { time: 2, conc: 56 },
    { time: 4, conc: 32 },
  ];
  assert.equal(computeNcaLinLog({ points: pts, dose: 100, route: "iv-bolus", terminalPoints: Number.NaN }).ok, false);
  assert.equal(computeNcaLinLog({ points: pts, dose: 100, route: "iv-bolus", terminalPoints: 2 }).ok, false);
  assert.equal(computeNcaLinLog({ points: pts, dose: 100, route: "iv-bolus", terminalPoints: 9 }).ok, false);
});

check("HH solubility: no silent 1e10 clamp at extreme pH-pKa", () => {
  const r = computeHhPhSolubility({ s0MgMl: 0.05, pKa: 14, pH: 0, ionType: "base" });
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.foldOverIntrinsic > 1e13, String(r.foldOverIntrinsic));
});

check("Golden Gate: enzyme/ligase scale with reaction volume (1 uL per 20 uL)", () => {
  const r = computeGgReactionMasterMix({ enzymeName: "BsaI-HFv2", reactionVolUl: 40, totalDnaVolUl: 5 });
  assert.ok(r.ok);
  if (r.ok) assert.ok(near(r.typeIisEnzymeUl, 2) && near(r.t4LigaseUl, 2));
});

check("BigDye: negative water balance errors instead of clamping to 0", () => {
  assert.equal(computeBigDyeDilution({ reactions: 10, bigDyeUlPerRxn: 5, reactionVolUl: 10 }).ok, false);
  assert.equal(computeBigDyeDilution({ reactions: 10 }).ok, true);
});

check("PPB: fu cap and negative Kp,rbc surface QC warnings in table", () => {
  const fu = computeRedFuDilution({ cBuffer: 120, cPlasma: 100, cInitial: 100, dilutionFactor: 2 });
  assert.ok(fu.ok && fu.tableData.rows.some((row) => String(row[1]).includes("WARN")));
  const rb = computeBloodPlasmaRb({ cBlood: 40, cPlasma: 100, hematocrit: 0.45 });
  assert.ok(rb.ok && rb.kpRbc < 0 && rb.tableData.rows.some((row) => String(row[1]).includes("WARN")));
});

check("Hill overflow: large Hill coefficient stays finite", () => {
  const ro = computeFreeDrugRo({ freeConcNm: 25, kdNm: 5, hillN: 1000 });
  assert.ok(ro.ok && Number.isFinite(ro.roPct) && ro.roPct > 99.9);
  const bm = computeBiomarkerImaxShift({ concNm: 1, ic50Nm: 10, hillN: 1000 });
  assert.ok(bm.ok && Number.isFinite(bm.inhibitionPct) && bm.inhibitionPct < 0.1);
  const bp = computeBiophaseKe0Lag({ c0: 100, ke: 0.2, ke0: 0.5, ec50: 25, hillN: 1000, timeH: 2 });
  assert.ok(bp.ok && Number.isFinite(bp.effectAtTimePct));
});


console.log(`\n${passed}/${passed} checks passed.`);
