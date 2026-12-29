// Sweep 189 Lane D pins (UNRUN at sweep time): new lab/clinical
// tools in Batches 112-119. Zero-valid endpoints, overflow/underflow
// guards, display precision, clinical score typing, sign labelling.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeContentUniformityAv, computeUnitDeviation } from "../../src/lib/usp905-content-uniformity-calc";
import { computeMeld, computeMeldNa } from "../../src/lib/child-pugh-meld-calc";
import { computeAngleOfRepose } from "../../src/lib/carr-hausner-flow-calc";
import { computeFriability, computeTabletTensileStrength, computeTabletWeightDeviation } from "../../src/lib/tablet-friability-calc";
import { computeFreeWaterDeficit } from "../../src/lib/corrected-electrolytes-calc";
import { computeLossOnDrying } from "../../src/lib/moisture-water-activity-calc";
import { computeAaGradient, computeOxygenationIndex } from "../../src/lib/aa-gradient-pf-calc";
import { computeHplcResolution, computeHplcPlates, computeUspTailing } from "../../src/lib/hplc-resolution-plates-calc";
import { computeDeliveredDose, computeFineParticleFraction, computeDoseUniformity } from "../../src/lib/inhaler-dose-uniformity-calc";
import { computeCoatingGain, computeCoatingMass, computeCoatingYield } from "../../src/lib/tablet-coating-weight-gain-calc";
import { computeVisibleExposure } from "../../src/lib/photostability-ich-q1b-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const tableText = (r: { ok: boolean; tableData?: { rows: unknown[][] } }) =>
  JSON.stringify(r.tableData?.rows ?? []);

check("zero-valid measured endpoints are accepted", () => {
  const av = computeContentUniformityAv({ meanPct: 100, sdPct: 0, n: 10 });
  assert.ok(av.ok && av.acceptanceValue === 0 && av.passesL1, "SD 0");
  const unit = computeUnitDeviation({ unitPct: 0 });
  assert.ok(unit.ok && unit.deviationPct === -100 && !unit.withinStage2, "unit 0% LC");
  const angle = computeAngleOfRepose({ pileHeightCm: 0 });
  assert.ok(angle.ok && angle.angleDeg === 0, "flat pile");
  const friab = computeFriability({ finalWeightG: 0, initialWeightG: 6.5 });
  assert.ok(friab.ok && friab.lossPct === 100 && !friab.passes, "friability 100% loss");
  const tensile = computeTabletTensileStrength({ crushingForceN: 0 });
  assert.ok(tensile.ok && tensile.tensileMpa === 0, "zero crushing force");
  const weight = computeTabletWeightDeviation({ tabletWeightMg: 0 });
  assert.ok(weight.ok && weight.deviationPct === -100, "missing tablet");
  const lod = computeLossOnDrying({ finalWeightG: 0, initialWeightG: 10 });
  assert.ok(lod.ok && lod.lodPct === 100, "LOD 100%");
  const rs = computeHplcResolution({ retentionDiffMin: 0 });
  assert.ok(rs.ok && rs.resolution === 0 && !rs.baseline, "co-eluting peaks Rs 0");
  const delivered = computeDeliveredDose({ deliveredMcg: 0 });
  assert.ok(delivered.ok && delivered.pctLabel === 0, "empty inhaler");
  const uniformity = computeDoseUniformity({ dosePctLabel: 0 });
  assert.ok(uniformity.ok && !uniformity.withinWindow, "0% label dose");
  const gain = computeCoatingGain({ coatedMg: 0 });
  assert.ok(gain.ok && gain.gainPct === -100, "no coated tablet");
  const yld = computeCoatingYield({ coatedBatchKg: 0 });
  assert.ok(yld.ok && yld.yieldPct === 0, "batch lost");
});

check("overflow/underflow: representable results, no Infinity ok:true", () => {
  assert.ok(!computeHplcPlates({ retentionMin: 1e-200, widthMin: 0.2 }).ok,
    "plates underflow must not return HETP Infinity");
  const tailing = computeUspTailing({ backWidth: 1e308, frontWidth: 1e308 });
  assert.ok(tailing.ok && tailing.tailing === 1, "tailing a=b=1e308");
  const rs = computeHplcResolution({ retentionDiffMin: 1, width1Min: 1e308, width2Min: 1e308 });
  assert.ok(rs.ok && rs.resolution > 0 && rs.resolution < 1e-307, "resolution width-sum overflow");
  const fpf = computeFineParticleFraction({ fineMcg: 1e308, deliveredMcg: 1e308 });
  assert.ok(fpf.ok && fpf.fpfPct === 100, "FPF at equal huge doses");
  const delivered = computeDeliveredDose({ deliveredMcg: 1e308, labelMcg: 1e308 });
  assert.ok(delivered.ok && delivered.pctLabel === 100, "delivered at equal huge doses");
  const gain = computeCoatingGain({ coatedMg: 1.5e308, coreMg: 1e308 });
  assert.ok(gain.ok && Math.abs(gain.gainPct - 50) < 1e-12, "coating gain huge");
  const mass = computeCoatingMass({ gainPct: 100, coreMg: 1e308 });
  assert.ok(mass.ok && mass.coatingMg === 1e308, "coating mass huge");
  const yld = computeCoatingYield({ coatedBatchKg: 1e308, theoreticalKg: 1e308 });
  assert.ok(yld.ok && yld.yieldPct === 100, "yield at equal huge batches");
  const photo = computeVisibleExposure({ luxHours: 1e308 });
  assert.ok(photo.ok && Number.isFinite(photo.pctOfTarget) && photo.pctOfTarget > 0,
    "photostability pct huge");
  const oi = computeOxygenationIndex({ meanAirwayPressureCmH2o: 1e308, fio2: 0.6, pao2MmHg: 1e308 });
  assert.ok(oi.ok && Math.abs(oi.oxygenationIndex - 60) < 1e-9, "oxygenation index huge");
  const tensile = computeTabletTensileStrength({ crushingForceN: 1e308, diameterMm: 1e154, thicknessMm: 1e154 });
  assert.ok(tensile.ok && Math.abs(tensile.tensileMpa - 2 / Math.PI) < 1e-12, "tensile huge");
});

check("normal values unchanged by reordering", () => {
  const d = computeDeliveredDose({ deliveredMcg: 85 });
  assert.ok(d.ok && d.pctLabel === 85);
  const g = computeCoatingGain({ coatedMg: 515 });
  assert.ok(g.ok && g.gainPct === 3);
  const y = computeCoatingYield({ coatedBatchKg: 47.5 });
  assert.ok(y.ok && y.yieldPct === 95);
  const t = computeUspTailing({ backWidth: 0.12 });
  assert.ok(t.ok && Math.abs(t.tailing - 1.1) < 1e-12);
  const rs = computeHplcResolution({ retentionDiffMin: 0.6 });
  assert.ok(rs.ok && Math.abs(rs.resolution - 2.7272727) < 1e-6 && rs.baseline);
});

check("clinical score typing: dialysis boolean, MELD-Na integer MELD", () => {
  const badDialysis = computeMeld({
    bilirubinMgDl: 2, creatinineMgDl: 1.2, dialysis: "false" as never,
  });
  assert.ok(!badDialysis.ok, "string dialysis must not set creatinine to 4");
  assert.ok(!computeMeldNa({ sodiumMmolL: 130, meld: 20.5 }).ok,
    "fractional MELD refused");
  assert.ok(computeMeldNa({ sodiumMmolL: 130, meld: 20 }).ok, "integer MELD accepted");
});

check("sign labelling: A-a, water deficit, coating gain, max-SD dialog", () => {
  const aa = computeAaGradient({ pao2MmHg: 120 });
  assert.ok(aa.ok && aa.aaGradient < 0 && tableText(aa).includes("warning: PaO2 exceeds"),
    "negative A-a gradient flagged");
  const deficit = computeFreeWaterDeficit({ sodium: 120, weightKg: 70 });
  assert.ok(deficit.ok && deficit.deficitL < 0
    && tableText(deficit).includes("Free-water excess"), "negative deficit labelled excess");
  const gain = computeCoatingGain({ coatedMg: 490, coreMg: 500 });
  assert.ok(gain.ok && gain.gainPct < 0 && tableText(gain).includes("warning: coated weight below core"),
    "negative coating gain flagged");
  assert.ok(src("src/components/usp905-content-uniformity-dialog.tsx")
    .includes("mean alone exceeds L1"), "max-SD dialog shows none, not a negative SD");
});

check("display precision: Batches 112-115 no toFixed zeroing", () => {
  for (const rel of [
    "src/lib/usp905-content-uniformity-calc.ts",
    "src/lib/carr-hausner-flow-calc.ts",
    "src/lib/anion-osmolal-gap-calc.ts",
    "src/lib/tablet-friability-calc.ts",
    "src/lib/corrected-electrolytes-calc.ts",
    "src/lib/moisture-water-activity-calc.ts",
    "src/lib/aa-gradient-pf-calc.ts",
    "src/components/usp905-content-uniformity-dialog.tsx",
    "src/components/carr-hausner-flow-dialog.tsx",
    "src/components/anion-osmolal-gap-dialog.tsx",
    "src/components/tablet-friability-dialog.tsx",
    "src/components/corrected-electrolytes-dialog.tsx",
    "src/components/moisture-water-activity-dialog.tsx",
    "src/components/aa-gradient-pf-dialog.tsx",
  ]) {
    assert.ok(!src(rel).includes(".toFixed("), `${rel} must not display-zero small values`);
  }
  const friab = computeFriability({ finalWeightG: 6.49974, initialWeightG: 6.5 });
  assert.ok(friab.ok && tableText(friab).includes("0.004"), "small friability loss visible");
  const av = computeContentUniformityAv({ meanPct: 100, sdPct: 0.001, n: 10 });
  assert.ok(av.ok && tableText(av).includes("0.002400"), "small AV visible");
});

console.log(`${passed}/6 sweep189 lab112-119 checks passed.`);
