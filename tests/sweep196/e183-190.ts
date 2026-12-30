// Sweep196 Lane E pins: Batches 183-190 (684 -> 716 tools) + gate tail.
// Code-reading audit fixes; pins are UNRUN in the lane (coordinator gate runs them).
import assert from "node:assert/strict";
import { computeOritaInfusion } from "../../src/lib/oritavancin-pk-dosing-calc";
import { computeRifaxCourseTabs } from "../../src/lib/rifaximin-he-pk-calc";
import { computeFosfoRenalGate } from "../../src/lib/fosfomycin-uti-pk-calc";
import { computeDalbaRenalGate } from "../../src/lib/dalbavancin-pk-dosing-calc";
import { computeFidaxoCourseTabs } from "../../src/lib/fidaxomicin-pk-dosing-calc";
import { computeIceRichness } from "../../src/stats/column/ice-incidence-est";
import { computeJackknife1Richness } from "../../src/stats/column/jackknife1-richness-est";
import { computeJackknife2Richness } from "../../src/stats/column/jackknife2-richness-est";
import { computeChao2Richness } from "../../src/stats/column/chao2-incidence-richness";
import { computeHurlbertPie } from "../../src/stats/column/hurlbert-pie-calc";
import { computeCamargoEvenness } from "../../src/stats/column/camargo-evenness-calc";
import { computeMcIntoshDiversity } from "../../src/stats/column/mcintosh-diversity-calc";
import { computeSheldonEvenness } from "../../src/stats/column/sheldon-evenness-calc";
import { computeBullaEvenness } from "../../src/stats/column/bulla-evenness-calc";
import { computeAlataloEvenness } from "../../src/stats/column/alatalo-evenness-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}

check("oritavancin infusion rejects unknown product (no Kimyrsa diluent fallback)", () => {
  const r = computeOritaInfusion({ product: "bogus" as never });
  assert.equal(r.ok, false);
  const ok = computeOritaInfusion({ product: "orbactiv" });
  assert.ok(ok.ok && ok.diluentWarning.includes("D5W ONLY"));
});

check("rifaximin course tabs rejects unknown indication", () => {
  assert.equal(computeRifaxCourseTabs({ indication: "bogus" as never }).ok, false);
  const r = computeRifaxCourseTabs({ indication: "he" });
  assert.ok(r.ok && r.tablets === 60);
});

check("fosfomycin IV renal gate follows SmPC % of daily dose bands", () => {
  const full = computeFosfoRenalGate({ crclMlMin: 40 });
  assert.ok(full.ok && full.dailyDosePct === 100 && full.ivIntervalHr === 8);
  const b70 = computeFosfoRenalGate({ crclMlMin: 35 });
  assert.ok(b70.ok && b70.dailyDosePct === 70 && Math.abs(b70.dailyDoseG - 8.4) < 1e-9);
  const b60 = computeFosfoRenalGate({ crclMlMin: 25 });
  assert.ok(b60.ok && b60.dailyDosePct === 60);
  const b40 = computeFosfoRenalGate({ crclMlMin: 15 });
  assert.ok(b40.ok && b40.dailyDosePct === 40);
  const b20 = computeFosfoRenalGate({ crclMlMin: 5 });
  assert.ok(b20.ok && b20.dailyDosePct === 20 && b20.status.includes("2 g after each session"));
});

check("dalbavancin renal gate: regular HD means no reduction", () => {
  const red = computeDalbaRenalGate({ crclMlMin: 20 });
  assert.ok(red.ok && red.adjustedSingleMg === 1125);
  const hd = computeDalbaRenalGate({ crclMlMin: 5, onHemodialysis: true });
  assert.ok(hd.ok && hd.adjustedSingleMg === 1500);
});

check("fidaxomicin course tabs are whole tablets", () => {
  const r = computeFidaxoCourseTabs({ days: 7, dosesPerDay: 2, mgPerDose: 200 });
  assert.ok(r.ok && r.totalTabs === 14);
  const frac = computeFidaxoCourseTabs({ days: 1, dosesPerDay: 1, mgPerDose: 100 });
  assert.ok(frac.ok && frac.totalTabs === 1);
});

check("ICE gamma uses R_infreq, validates it, and discloses the T assumption", () => {
  const inc = [1, 1, 2, 2, 3, 5, 11, 12];
  const assumed = computeIceRichness({ incidences: inc, nSamples: 12 });
  assert.ok(assumed.ok && assumed.rInfreq === 12);
  assert.ok(JSON.stringify(assumed.tableData).includes("assumed = T"));
  const exact = computeIceRichness({ incidences: inc, nSamples: 12, rInfreq: 6 });
  assert.ok(exact.ok && exact.gamma2 > assumed.gamma2 && exact.sIce > assumed.sIce);
  assert.equal(computeIceRichness({ incidences: inc, nSamples: 12, rInfreq: 13 }).ok, false);
  assert.equal(computeIceRichness({ incidences: [1, 2, 9], nSamples: 12, rInfreq: 5 }).ok, false);
});

check("jackknife-1 rejects incidence > k and does not fabricate an SE", () => {
  assert.equal(computeJackknife1Richness({ counts: [11, 1], nSamples: 10 }).ok, false);
  const r = computeJackknife1Richness({ counts: [1, 1, 2, 5, 10], nSamples: 10 });
  assert.ok(r.ok && Math.abs(r.jack1 - 6.8) < 1e-9 && r.se === null);
});

check("jackknife-2 completeness never exceeds 100%", () => {
  const r = computeJackknife2Richness({ sObs: 10, q1: 0, q2: 10, nSamples: 3 });
  assert.ok(r.ok && r.jack2 < 10 && r.completenessPct === 100);
});

check("chao2 CI centres on the headline estimate (non-degenerate at Q1 = 1)", () => {
  const r = computeChao2Richness({ sObs: 10, q1: 1, q2: 5, nSamples: 10 });
  assert.ok(r.ok && r.chao2 > 10 && r.ciLow < r.chao2 && r.ciHigh > r.chao2);
  const bc = computeChao2Richness({ sObs: 10, q1: 4, q2: 0, nSamples: 5 });
  assert.ok(bc.ok && bc.ciLow < bc.chao2 && bc.ciHigh > bc.chao2);
});

check("hurlbert PIE = 1 for all singletons, ENS undefined not an error", () => {
  const r = computeHurlbertPie({ counts: [1, 1, 1, 1] });
  assert.ok(r.ok && r.pie === 1 && r.effectiveSpecies === null);
});

check("evenness/diversity engines are overflow-safe at 1e308 weights", () => {
  const huge = [1e308, 1e308];
  const cam = computeCamargoEvenness({ counts: huge });
  assert.ok(cam.ok && Math.abs(cam.camargoE - 1) < 1e-12);
  const mc = computeMcIntoshDiversity({ counts: huge });
  assert.ok(mc.ok && Math.abs(mc.evenness - 1) < 1e-9 && mc.uNorm !== null && Number.isFinite(mc.uNorm));
  const mcOver = computeMcIntoshDiversity({ counts: [1.5e308, 1.5e308] });
  assert.ok(mcOver.ok && Math.abs(mcOver.evenness - 1) < 1e-9 && mcOver.uNorm === null); // U=2.12e308 exceeds finite range
  const sh = computeSheldonEvenness({ abundances: huge });
  assert.ok(sh.ok && Math.abs(sh.sheldonE - 1) < 1e-12);
  const bu = computeBullaEvenness({ abundances: huge });
  assert.ok(bu.ok && Math.abs(bu.evennessE - 1) < 1e-12);
  const al = computeAlataloEvenness({ abundances: huge });
  assert.ok(al.ok && Math.abs(al.f21 - 1) < 1e-9);
});

console.log(`sweep196 e183-190: ${passed} checks passed`);
