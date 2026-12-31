// Sweep197 Lane E pins: Batches 212-217 (800 -> 824 tools).
// Code-reading audit fixes; pins are UNRUN in the lane (coordinator gate runs them).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeAmkNtmDose, computeAmkTdmGate } from "../../src/lib/amikacin-ntm-pk-dosing-calc";
import { computeAzmQtcGate } from "../../src/lib/azithromycin-ntm-pk-dosing-calc";
import { computeClrNtmDose } from "../../src/lib/clarithromycin-ntm-pk-dosing-calc";
import { computeStmWeightDose } from "../../src/lib/streptomycin-tb-pk-dosing-calc";
import { computeGroStrandQc } from "../../src/lib/gro-seq-runon-qc-calc";
import { computeNetLinkerQc } from "../../src/lib/net-seq-pol2-qc-calc";
import { computeStsDecapQc } from "../../src/lib/start-seq-tss-qc-calc";
import { computeTtsIntronQc } from "../../src/lib/tt-seq-labeling-qc-calc";
import { computeAnderbergDissim } from "../../src/stats/column/anderberg-dissim";
import { computeColeAssoc } from "../../src/stats/column/cole-assoc-index";
import { computeDoolittleSkill } from "../../src/stats/column/doolittle-skill-index";
import { computeForbesAssoc } from "../../src/stats/column/forbes-assoc-index";
import { computeGilbertSkill } from "../../src/stats/column/gilbert-skill-index";
import { computeHeidkeSkill } from "../../src/stats/column/heidke-skill-index";
import { computeMichaelBinary } from "../../src/stats/column/michael-binary-sim";
import { computePeirceSkill } from "../../src/stats/column/peirce-skill-index";
import { computeSimpsonBeta } from "../../src/stats/column/simpson-beta-div";
import { computeSokalSneath3 } from "../../src/stats/column/sokal-sneath3-sim";
import { computeSokalSneath4 } from "../../src/stats/column/sokal-sneath4-sim";
import { computeSokalSneath5 } from "../../src/stats/column/sokal-sneath5-sim";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}
const H = 1e308;
const near = (x: number, y: number) => Math.abs(x - y) < 1e-12;

check("amikacin TDM peak target is schedule-aware (daily 35-45, TIW 65-80, ATS/ERS/ESCMID/IDSA)", () => {
  const daily = computeAmkTdmGate({ peakUgMl: 40, troughUgMl: 1.5, schedule: "daily" });
  assert.ok(daily.ok && daily.status.startsWith("TARGET"));
  const tiwLow = computeAmkTdmGate({ peakUgMl: 40, troughUgMl: 1.5, schedule: "tiw" });
  assert.ok(tiwLow.ok && tiwLow.status.startsWith("SUBTHERAPEUTIC"));
  const tiwTarget = computeAmkTdmGate({ peakUgMl: 70, troughUgMl: 1.5, schedule: "tiw" });
  assert.ok(tiwTarget.ok && tiwTarget.status.startsWith("TARGET"));
  const tiwHigh = computeAmkTdmGate({ peakUgMl: 90, troughUgMl: 1.5, schedule: "tiw" });
  assert.ok(tiwHigh.ok && tiwHigh.status.startsWith("HIGH PEAK"));
  const hold = computeAmkTdmGate({ peakUgMl: 42, troughUgMl: 8, schedule: "tiw" });
  assert.ok(hold.ok && hold.status.startsWith("HOLD"));
  assert.equal(computeAmkTdmGate({ peakUgMl: 42, schedule: "weekly" }).ok, false);
  const dose = computeAmkNtmDose({ weightKg: 60, schedule: "daily" });
  assert.ok(dose.ok && dose.doseMg === 900);
});

check("streptomycin age cap reachable and age is integer years", () => {
  const older = computeStmWeightDose({ weightKg: 80, ageYr: 70 });
  assert.ok(older.ok && older.doseMg === 750 && older.maxCapMg === 750);
  assert.equal(computeStmWeightDose({ weightKg: 80, ageYr: 59.5 }).ok, false);
});

check("clinical tables show exact threshold inputs (no rounded contradiction)", () => {
  const q = computeAzmQtcGate({ qtcMs: 499.6 });
  assert.ok(q.ok && q.status.startsWith("CAUTION"));
  assert.ok(q.ok && JSON.stringify(q.tableData.rows).includes("499.6"));
  const c = computeClrNtmDose({ regimen: "daily", weightKg: 49.96 });
  assert.ok(c.ok && c.doseMg === 500);
  assert.ok(c.ok && JSON.stringify(c.tableData.rows).includes("49.96"));
});

check("seq read counts are integers", () => {
  assert.equal(computeGroStrandQc({ senseReads: 92.5, totalReads: 100 }).ok, false);
  assert.equal(computeNetLinkerQc({ ligatedReads: 82, totalReads: 100.5 }).ok, false);
  assert.equal(computeStsDecapQc({ cappedReads: 86.5, totalReads: 100 }).ok, false);
  assert.equal(computeTtsIntronQc({ intronReads: 60, exonReads: 99.5 }).ok, false);
});

check("forbes a=0 and sokal-sneath3 no-matches are valid zero results", () => {
  const f = computeForbesAssoc({ a: 0, b: 5, c: 5, d: 10 });
  assert.ok(f.ok && f.forbesF === 0 && f.log2Enrich === null);
  const s = computeSokalSneath3({ a: 0, b: 5, c: 5, d: 0 });
  assert.ok(s.ok && s.ss3Ratio === 0 && s.log2MatchRatio === null);
});

check("binary/skill indices are scale-invariant at 1e308 counts", () => {
  const and = computeAnderbergDissim({ a: H, b: H, c: H });
  assert.ok(and.ok && near(and.andSim, 0.2) && near(and.andDist, 0.8));
  const cole = computeColeAssoc({ a: H, b: 0, c: 0, d: H });
  assert.ok(cole.ok && near(cole.coleC7, 1));
  const doo = computeDoolittleSkill({ a: H, b: H, c: H, d: H });
  assert.ok(doo.ok && near(doo.css, 0) && near(doo.ppv, 0.5));
  const forb = computeForbesAssoc({ a: H, b: H, c: H, d: H });
  assert.ok(forb.ok && near(forb.forbesF, 1) && forb.log2Enrich !== null && near(forb.log2Enrich, 0));
  const gil = computeGilbertSkill({ a: H, b: H, c: H, d: H });
  assert.ok(gil.ok && near(gil.ets, 0) && near(gil.csi, 1 / 3) && near(gil.aRef / H, 1));
  const hei = computeHeidkeSkill({ a: H, b: 0, c: 0, d: H });
  assert.ok(hei.ok && near(hei.hss, 1) && near(hei.accuracy, 1));
  const mic = computeMichaelBinary({ a: H, b: 0, c: 0, d: H });
  assert.ok(mic.ok && near(mic.michaelM, 1));
  const pei = computePeirceSkill({ a: H, b: H, c: H, d: H });
  assert.ok(pei.ok && near(pei.pss, 0) && near(pei.hitRate, 0.5));
  const sim = computeSimpsonBeta({ a: H, b: H, c: H });
  assert.ok(sim.ok && near(sim.betaSim, 0.5) && near(sim.betaSor, 0.5) && near(sim.betaSne, 0));
  const ss3 = computeSokalSneath3({ a: H, b: H, c: H, d: H });
  assert.ok(ss3.ok && ss3.ss3Ratio !== null && near(ss3.ss3Ratio, 1));
  const ss4 = computeSokalSneath4({ a: H, b: H, c: H, d: H });
  assert.ok(ss4.ok && near(ss4.ss4Sim, 0.5));
  const ss5 = computeSokalSneath5({ a: H, b: 0, c: 0, d: H });
  assert.ok(ss5.ok && near(ss5.ss5Sim, 1));
});

check("dialogs expose every engine parameter (no fabricated defaults)", () => {
  const want: Record<string, string[]> = {
    "amikacin-ntm-pk-dosing-dialog.tsx": ["amk-sched", "amk-tr", "amk-scr"],
    "clarithromycin-ntm-pk-dosing-dialog.tsx": ["clr-reg", "clr-cyp"],
    "rifampin-tb-pk-dosing-dialog.tsx": ["rif-reg"],
    "streptomycin-tb-pk-dosing-dialog.tsx": ["stm-age", "stm-tin"],
    "gro-seq-runon-qc-dialog.tsx": ["gro-ov", "gro-tot"],
    "icshape-rna-qc-dialog.tsx": ["ics-ov", "ics-inp"],
    "net-seq-pol2-qc-dialog.tsx": ["net-ov", "net-tot"],
    "slam-seq-conv-qc-dialog.tsx": ["slm-ov"],
    "start-seq-tss-qc-dialog.tsx": ["sts-ov", "sts-tot"],
    "tt-seq-labeling-qc-dialog.tsx": ["tts-ov", "tts-inp", "tts-exon"],
  };
  for (const [file, ids] of Object.entries(want)) {
    const src = readFileSync(new URL(`../../src/components/${file}`, import.meta.url), "utf8");
    for (const id of ids) assert.ok(src.includes(`data-testid="${id}"`), `${file} missing ${id}`);
  }
});

console.log(`sweep197 e212-217 pins: ${passed} checks passed`);
