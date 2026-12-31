// Sweep197 Lane D (Batches 205-211) pins — UNRUN (code-reading sweep).
import assert from "node:assert/strict";
import { computeEmbWeightDose } from "../../src/lib/ethambutol-tb-pk-dosing-calc";
import { computeRpnRegimen, computeRpnMealCheck } from "../../src/lib/rifapentine-tb-pk-dosing-calc";
import { computeLevTbRegimen, computeLevRenalGate } from "../../src/lib/levofloxacin-tb-pk-dosing-calc";
import { computeInhWeightDose } from "../../src/lib/isoniazid-tb-pk-dosing-calc";
import { computePyzWeightDose } from "../../src/lib/pyz-tb-pk-dosing-calc";
import { computeRbtPeakTdm } from "../../src/lib/rifabutin-tb-pk-dosing-calc";
import { computeChipNscRscQc } from "../../src/lib/chip-seq-peak-qc-calc";
import { computeRogersTanimoto } from "../../src/stats/column/rogers-tanimoto-sim";
import { computeRusselRao } from "../../src/stats/column/russel-rao-sim";
import { computeSokalMichener } from "../../src/stats/column/sokal-michener-sim";
import { computeYuleQ } from "../../src/stats/column/yule-q-association";
import { computeSokalSneath } from "../../src/stats/column/sokal-sneath-sim";
import { computePhiBinary } from "../../src/stats/column/phi-binary-corr";
import { computeBubSim } from "../../src/stats/column/baroni-urbani-buser";
import { computeHamannSim } from "../../src/stats/column/hamann-sim-calc";
import { computeOchiaiBinary } from "../../src/stats/column/ochiai-binary-sim";
import { computeJaccardBinary } from "../../src/stats/column/jaccard-binary-dist";
import { computeYuleY } from "../../src/stats/column/yule-y-colligation";
import { computeSokalSneath2 } from "../../src/stats/column/sokal-sneath2-sim";
import { computeKulczynskiBinary } from "../../src/stats/column/kulczynski-binary-sim";
import { computeBraunBlanquet } from "../../src/stats/column/braun-blanquet-sim";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }
const H = 1e308;

check("ethambutol daily dose capped at 1600 mg", () => {
  const d = computeEmbWeightDose({ weightKg: 200, mgPerKg: 25 });
  assert.ok(d.ok && d.roundedMg === 1600);
  const e = computeEmbWeightDose({ weightKg: 100, mgPerKg: 25 });
  assert.ok(e.ok && e.roundedMg === 1600);
});
check("rifapentine 3HP weight bands, HPMZ >=40 kg gate", () => {
  assert.equal(computeRpnRegimen({ regimen: "3hp", weightKg: 60 }).ok && (computeRpnRegimen({ regimen: "3hp", weightKg: 60 }) as { doseMg: number }).doseMg, 900);
  const lo = computeRpnRegimen({ regimen: "3hp", weightKg: 40 });
  assert.ok(lo.ok && lo.doseMg === 750);
  const lo2 = computeRpnRegimen({ regimen: "3hp", weightKg: 20 });
  assert.ok(lo2.ok && lo2.doseMg === 450);
  assert.equal(computeRpnRegimen({ regimen: "daily_1200", weightKg: 35 }).ok, false);
  const meal = computeRpnMealCheck({ meal: "high_fat" });
  assert.ok(meal.ok && meal.relBioavail > 1.4 && meal.relBioavail < 1.6);
});
check("levofloxacin adult bands and TB renal interval", () => {
  assert.equal(computeLevTbRegimen({ weightKg: 25 }).ok, false);
  const r = computeLevRenalGate({ crcl: 40 });
  assert.ok(r.ok && r.interval.startsWith("q24h"));
  const r2 = computeLevRenalGate({ crcl: 20 });
  assert.ok(r2.ok && r2.interval.includes("3x/week"));
});
check("isoniazid/pyrazinamide dispensable tablet steps", () => {
  const i = computeInhWeightDose({ weightKg: 33, schedule: "daily" });
  assert.ok(i.ok && i.doseMg % 50 === 0 && i.doseMg <= 300);
  const p = computePyzWeightDose({ weightKg: 61 });
  assert.ok(p.ok && p.doseMg % 250 === 0 && p.doseMg <= 2000);
});
check("rifabutin peak target starts at 0.3; ChIP negative RSC is CHECK", () => {
  const t = computeRbtPeakTdm({ peakUgMl: 0.35 });
  assert.ok(t.ok && t.status.startsWith("TARGET"));
  const q = computeChipNscRscQc({ nsc: 1.3, rsc: -0.2 });
  assert.ok(q.ok && q.status.startsWith("CHECK"));
});
check("Yule Y perfect association is ok (no Infinity table text)", () => {
  const y = computeYuleY({ a: 5, b: 0, c: 0, d: 5 });
  assert.ok(y.ok && y.yuleY === 1 && y.oddsRatio === null);
});
check("binary similarities scale-invariant at 1e308 counts", () => {
  const rt = computeRogersTanimoto({ a: H, b: H, c: 0, d: 0 });
  assert.ok(rt.ok && Math.abs(rt.rtSim - 1 / 3) < 1e-12);
  const rr = computeRusselRao({ a: H, b: H, c: 0, d: 0 });
  assert.ok(rr.ok && Math.abs(rr.rrSim - 0.5) < 1e-12);
  const sm = computeSokalMichener({ a: H, b: H, c: 0, d: 0 });
  assert.ok(sm.ok && Math.abs(sm.smSim - 0.5) < 1e-12);
  const ss = computeSokalSneath({ a: H, b: H, c: 0 });
  assert.ok(ss.ok && Math.abs(ss.ssSim - 1 / 3) < 1e-12);
  const jd = computeJaccardBinary({ a: H, b: H, c: 0 });
  assert.ok(jd.ok && Math.abs(jd.jaccardSim - 0.5) < 1e-12);
  const oc = computeOchiaiBinary({ a: H, b: H, c: 0 });
  assert.ok(oc.ok && Math.abs(oc.ochiaiSim - Math.SQRT1_2) < 1e-12);
  const ku = computeKulczynskiBinary({ a: H, b: H, c: 0 });
  assert.ok(ku.ok && Math.abs(ku.k2Sim - 0.75) < 1e-12);
  const bb = computeBraunBlanquet({ a: H, b: H, c: 0 });
  assert.ok(bb.ok && Math.abs(bb.bbSim - 0.5) < 1e-12 && Math.abs(bb.simpsonOverlap - 1) < 1e-12);
  const ss2 = computeSokalSneath2({ a: H, b: 0, c: 0, d: H });
  assert.ok(ss2.ok && ss2.ss2Sim === 1);
  const bub = computeBubSim({ a: H, b: 0, c: 0, d: H });
  assert.ok(bub.ok && bub.bubSim === 1);
  const yq = computeYuleQ({ a: H, b: 1, c: 1, d: H });
  assert.ok(yq.ok && yq.yuleQ > 0.999999);
  const yy = computeYuleY({ a: H, b: 1, c: 1, d: H });
  assert.ok(yy.ok && yy.yuleY > 0.999999);
  const hm = computeHamannSim({ a: H, b: 0, c: 0, d: H });
  assert.ok(hm.ok && hm.hamannH === 1 && hm.n === null);
  const ph = computePhiBinary({ a: 5e307, b: 1, c: 1, d: 5e307 });
  assert.ok(ph.ok && ph.phi > 0.999999);
});

console.log(`sweep197 d205-211: ${passed} checks passed`);
