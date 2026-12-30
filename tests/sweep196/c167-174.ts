// Sweep196 Lane C pins: Batches 167-174 (620 -> 652 tools).
// UNRUN at authoring time (code-reading sweep); expected values are
// hand-derived in the comments.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeErtapenemFtMic } from "../../src/lib/ertapenem-renal-pkpd-calc";
import { computeCazaviRenalDose } from "../../src/lib/ceftazidime-avibactam-pk-calc";
import { computeEmbPzaWeightDose } from "../../src/lib/ethambutol-pyrazinamide-pk-calc";
import { computeCeftoloRenalDose } from "../../src/lib/ceftolozane-tazo-pkpd-calc";
import { computeTeicoTroughTarget } from "../../src/lib/teicoplanin-trough-pk-calc";
import { computeDamidGatcDensity } from "../../src/lib/damid-seq-lamina-calc";
import { computeRepliseqElRatio, computeRepliseqPulseLabel } from "../../src/lib/brdu-seq-replication-calc";
import { computeChirpEvenOddQc } from "../../src/lib/chrip-seq-rna-chromatin-calc";
import { computeBruPulseMix } from "../../src/lib/bru-seq-pulse-calc";
import { computeChao1Richness } from "../../src/stats/column/chao1-richness-estimator";
import { computeJensenShannonDivergence } from "../../src/stats/column/jensen-shannon-divergence";
import { computeKullbackLeiblerDiscrete } from "../../src/stats/column/kullback-leibler-discrete";
import { computeMorisitaHornOverlap } from "../../src/stats/column/morisita-horn-overlap";
import { computeRenyiEntropyDiscrete } from "../../src/stats/column/renyi-entropy-discrete";
import { computeClsiEp08LinearityCheck } from "../../src/stats/column/clsi-ep08-linearity-check";
import { computeClsiEp33DriftVerify } from "../../src/stats/column/clsi-ep33-drift-verify";
import { computeCochranArmitageExact } from "../../src/stats/column/cochran-armitage-exact";
import { computeEnergyDistanceTwoSample } from "../../src/stats/column/energy-distance-two-sample";
import { computeMmdRbfTwoSample } from "../../src/stats/column/mmd-rbf-two-sample";

let passed = 0;
function check(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

check("fT>MIC counts only the part of the infusion above MIC", () => {
  // Ertapenem 1 g q24h, CrCl 60, 70 kg, MIC 9: Css_free=114.29,
  // Cmax_free=9.308, Cmin_free=0.185, ke=1/6. Up-crossing at 0.482 h
  // into the 0.5 h infusion + 0.202 h decay = 0.915% of 24 h
  // (whole-infusion formula gave 2.925%).
  const r = computeErtapenemFtMic({ doseMg: 1000, intervalHr: 24, infusionHr: 0.5, crclMlMin: 60, weightKg: 70, micMgL: 9 });
  assert.ok(r.ok && Math.abs(r.ftAboveMicPct - 0.9153) < 0.01, JSON.stringify(r));
});

check("CAZ-AVI renal bands split q24/q48 and handle decimal CrCl", () => {
  const q24 = computeCazaviRenalDose({ crclMlMin: 10 });
  assert.ok(q24.ok && q24.recommendedRegimen === "0.94 g q24h");
  const q48 = computeCazaviRenalDose({ crclMlMin: 5 });
  assert.ok(q48.ok && q48.recommendedRegimen.includes("q48h"));
  const dec = computeCazaviRenalDose({ crclMlMin: 30.4 });
  assert.ok(dec.ok && dec.recommendedRegimen === "1.25 g q8h");
  assert.ok(dec.ok && String(dec.tableData.rows[0][0]).includes("30.4"));
});

check("EMB/PZA adult weight band starts at 40 kg", () => {
  assert.equal(computeEmbPzaWeightDose({ weightKg: 39 }).ok, false);
  assert.equal(computeEmbPzaWeightDose({ weightKg: 25 }).ok, false);
  const r = computeEmbPzaWeightDose({ weightKg: 40 });
  assert.ok(r.ok && r.embMg === 800 && r.pzaMg === 1000);
});

check("unknown indications error instead of silently falling back", () => {
  assert.equal(computeCeftoloRenalDose({ crclMlMin: 70, indication: "uti" as never }).ok, false);
  assert.equal(computeTeicoTroughTarget({ cminMgL: 22, indication: "severe" as never }).ok, false);
  const hd = computeCeftoloRenalDose({ crclMlMin: 10 });
  assert.ok(hd.ok && hd.recommendedRegimen.includes("ESRD on HD"));
});

check("fractional counts and impossible dilutions are rejected", () => {
  assert.equal(computeDamidGatcDensity({ gatcSites: 100.5, genomeMb: 3000 }).ok, false);
  assert.equal(computeRepliseqElRatio({ earlyReads: 400.5, lateReads: 100 }).ok, false);
  assert.equal(computeChirpEvenOddQc({ sharedPeaks: 60.5, evenPeaks: 100, oddPeaks: 100 }).ok, false);
  assert.equal(computeRepliseqPulseLabel({ cultureMl: 10, targetUm: 20000, stockMm: 10 }).ok, false);
  assert.equal(computeBruPulseMix({ cultureMl: 10, targetMm: 100, stockMm: 100 }).ok, false);
});

check("Chao1 SE uses the bias-corrected variance", () => {
  // f1=4, f2=2: var = 12/6 + 4*49/36 + 16*2*9/324 = 8.333, SE=2.887
  // (classic-estimator variance gave SE=5.292).
  const r = computeChao1Richness({ counts: [1, 1, 1, 1, 2, 2, 5, 12, 28] });
  assert.ok(r.ok && r.chao1 === 11 && Math.abs(r.se - 2.8868) < 0.001, JSON.stringify(r));
});

check("divergence/entropy tools are scale-invariant at 1e308 weights", () => {
  const js = computeJensenShannonDivergence({ distP: [1e308, 1e308], distQ: [1e308, 0] });
  assert.ok(js.ok && Math.abs(js.jsdBits - 0.31128) < 1e-4, JSON.stringify(js));
  const kl = computeKullbackLeiblerDiscrete({ distP: [1e308, 1e308], distQ: [1.5e308, 5e307] });
  assert.ok(kl.ok && Number.isFinite(kl.klPQBits));
  const mh = computeMorisitaHornOverlap({ sampleA: [1e308, 1e308], sampleB: [1e308, 1e308] });
  assert.ok(mh.ok && mh.overlap === 1);
  const re = computeRenyiEntropyDiscrete({ weights: [1e308, 1e308], alpha: 2 });
  assert.ok(re.ok && Math.abs(re.hAlphaBits - 1) < 1e-9);
});

check("EP08 verdict is unit-invariant (no absolute pivot/floor)", () => {
  const base = [{ x: 10, y: 20.1 }, { x: 20, y: 40.0 }, { x: 40, y: 79.8 }, { x: 80, y: 160.2 }];
  const a = computeClsiEp08LinearityCheck({ pairs: base });
  const tiny = computeClsiEp08LinearityCheck({ pairs: base.map((p) => ({ x: p.x * 1e-9, y: p.y * 1e-12 })) });
  assert.ok(a.ok && tiny.ok && tiny.verdict === a.verdict);
  assert.ok(a.ok && tiny.ok && Math.abs(tiny.maxRelDevPct - a.maxRelDevPct) < 1e-6);
});

check("EP33 drift % is scale-invariant at 1e308", () => {
  const v = [100, 100.5, 101, 101.2, 101.8, 102];
  const a = computeClsiEp33DriftVerify({ values: v });
  const b = computeClsiEp33DriftVerify({ values: v.map((x) => x * 1e306) });
  assert.ok(a.ok && b.ok && Math.abs(b.driftPct - a.driftPct) < 1e-9 && b.verdict === a.verdict);
});

check("Cochran-Armitage Z is affine-invariant in the scores", () => {
  const rows = [
    { score: 0, cases: 5, controls: 45 }, { score: 1, cases: 12, controls: 38 },
    { score: 2, cases: 22, controls: 28 }, { score: 3, cases: 30, controls: 20 },
  ];
  const a = computeCochranArmitageExact({ rows });
  assert.ok(a.ok && Math.abs(a.zStat - 5.6544) < 0.001, JSON.stringify(a));
  const shifted = computeCochranArmitageExact({ rows: rows.map((r) => ({ ...r, score: r.score * 1e150 + 1e155 })) });
  assert.ok(shifted.ok && Math.abs(shifted.zStat - a.zStat) < 1e-6);
  assert.ok(a.ok && String(a.tableData.rows[2][2]).includes("asymptotic"));
});

check("energy distance normalized index and MMD are scale-invariant", () => {
  const a = computeEnergyDistanceTwoSample({ groupA: [1, 2, 3, 4, 5], groupB: [5, 6, 7, 8, 9] });
  const b = computeEnergyDistanceTwoSample({ groupA: [1e307, 2e307, 3e307, 4e307, 5e307], groupB: [5e307, 6e307, 7e307, 8e307, 9e307] });
  assert.ok(a.ok && b.ok && Math.abs(b.normalizedE - a.normalizedE) < 1e-9);
  const m1 = computeMmdRbfTwoSample({ groupA: [1, 2, 3, 4, 5], groupB: [5, 6, 7, 8, 9] });
  const m2 = computeMmdRbfTwoSample({ groupA: [1e-200, 2e-200, 3e-200, 4e-200, 5e-200], groupB: [5e-200, 6e-200, 7e-200, 8e-200, 9e-200] });
  assert.ok(m1.ok && m2.ok && Math.abs(m2.mmd2Unbiased - m1.mmd2Unbiased) < 1e-9);
});

check("EMB dialog exposes CrCl; PK dialogs disclose fixed assumptions", () => {
  const emb = readFileSync(new URL("../../src/components/ethambutol-pyrazinamide-pk-dialog.tsx", import.meta.url), "utf8");
  assert.ok(emb.includes("ep-crcl") && emb.includes("crclMlMin: c"));
  const ert = readFileSync(new URL("../../src/components/ertapenem-renal-pkpd-dialog.tsx", import.meta.url), "utf8");
  assert.ok(ert.includes("assumes q24h"));
  const ctz = readFileSync(new URL("../../src/components/ceftolozane-tazo-pkpd-dialog.tsx", import.meta.url), "utf8");
  assert.ok(ctz.includes("assumes 3 g q8h"));
});

console.log(`${passed} sweep196 c167-174 checks passed.`);
