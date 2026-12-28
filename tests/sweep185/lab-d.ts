// Sweep 185 lane D pins (lab calculators Batches 59-60 + 69-82).
// UNRUN by lane author (code-reading only); coordinator gate must execute:
//   node --import tsx tests/sweep185/lab-d.ts
import assert from "node:assert/strict";
import { computeBlackLeffResponse, parseSchildPairsText } from "../../src/lib/radioligand-cheng-ki-calc";
import { computeNnDuplexThermo } from "../../src/lib/oligo-duplex-gibbs-calc";
import { parseExcipientsText } from "../../src/lib/formulation-tonicity-osmol-calc";
import { parseGeneCountsText, parseTwoSampleCountsText } from "../../src/lib/rna-seq-tpm-fpkm-calc";
import { parseLipidFilmText } from "../../src/lib/membrane-lipid-cmc-calc";
import { computeRenalDoseAdjust } from "../../src/lib/renal-gfr-dose-adjust-calc";
import { computePcrAnnealing, computeTouchdownSchedule } from "../../src/lib/pcr-touchdown-annealing-calc";
import { computeBatemanTmax, computeFlipFlopCheck } from "../../src/lib/bioavailability-flip-flop-calc";
import { computeSPhaseTransit } from "../../src/lib/cell-cycle-doubling-flow-calc";
import { computeFdaHedMrsd } from "../../src/lib/allometric-dose-hed-calc";
import { computeSternVolmer } from "../../src/lib/spectroscopy-circular-fluo-calc";
import { computeTiCsf } from "../../src/lib/toxicology-margin-ti-calc";
import { computeLigandEfficiency, computeLogDAtPh } from "../../src/lib/lipophilicity-logd-pka-calc";
import { computePlasmidCopy } from "../../src/lib/plasmid-copy-ligation-calc";
import { computePeptideChargePi } from "../../src/lib/isoelectric-charge-peptide-calc";
import { computeQpcrEfficiency } from "../../src/lib/qpcr-efficiency-calc";
import { computeElisaBackcalc } from "../../src/lib/elisa-4pl-backcalc-calc";
import { computeChipFoldEnrichment } from "../../src/lib/chromatin-chip-enrichment-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

check("Black-Leff apparent EC50 at n=2 (was Ka/sqrt(1+tau^2))", () => {
  const r = computeBlackLeffResponse({ emax: 100, kaM: 1e-7, tau: 3, agonistConcM: 1e-9, hillN: 2 });
  assert.ok(r.ok);
  // Ka / (sqrt(2+9) - 1) = 1e-7 / 2.31662479 = 4.3166e-8
  assert.ok(Math.abs(r.apparentEc50M - 4.3166e-8) < 1e-11);
});

check("self-complementary oligo is 50% annealed at its Tm", () => {
  const first = computeNnDuplexThermo({ sequence: "ATGCGTACGCAT", naMm: 50 });
  assert.ok(first.ok && first.isSelfComplementary);
  const atTm = computeNnDuplexThermo({ sequence: "ATGCGTACGCAT", naMm: 50, tempC: first.tmC });
  assert.ok(atTm.ok);
  assert.ok(Math.abs(atTm.fractionAnnealed - 0.5) < 0.01);
});

check("parser header-swallow: corrupt first rows refused, headers kept", () => {
  assert.equal(parseSchildPairsText("bad,2\n1e-8,11\n1e-7,101").ok, false);
  assert.equal(parseSchildPairsText("concM,doseRatio\n1e-9,2\n1e-8,11").ok, true);
  assert.equal(parseExcipientsText("NaCl,bad,58,2\nKCl,1,74,2").ok, false);
  assert.equal(parseExcipientsText("name,g/L,MW,i\nNaCl,9,58,2").ok, true);
  assert.equal(parseGeneCountsText("GENE1,bad,1000\nGENE2,10,1000").ok, false);
  assert.equal(parseGeneCountsText("gene,counts,lengthBp\nGENE2,10,1000").ok, true);
  assert.equal(parseTwoSampleCountsText("GENE1,bad,10\nGENE2,10,10").ok, false);
  assert.equal(parseLipidFilmText("POPC,bad,760,25\nPOPE,20,718,25").ok, false);
  assert.equal(parseLipidFilmText("name,molPct,mwDa,stockMgMl\nPOPC,100,760,25").ok, true);
});

check("Dettli Q capped at 1 when patient CrCl exceeds reference", () => {
  const r = computeRenalDoseAdjust({ normalDoseMg: 500, normalIntervalHr: 12, feUnchanged: 1, patientClcrMlMin: 200, normalClcrMlMin: 100 });
  assert.ok(r.ok && r.dettliQ === 1 && r.reducedDoseMg === 500 && r.extendedIntervalHr === 12);
});

check("PCR Ta not silently floored above primer Tm; touchdown bounds", () => {
  const r = computePcrAnnealing({ tmFwdC: 30, tmRevC: 30, polymerase: "taq" });
  assert.ok(r.ok && r.recommendedTaC === 25 && (r.warning ?? "").includes("below 40"));
  assert.equal(computeTouchdownSchedule({ startTempC: 200, endTempC: 100, stepPerCycleC: 1, plateauCycles: 10 }).ok, false);
});

check("Bateman ka/ke 2x apart at 1e-8 scale is not ka=ke", () => {
  const r = computeBatemanTmax({ doseMg: 100, vdL: 10, kaPerH: 1e-8, kePerH: 2e-8 });
  assert.ok(r.ok);
  // ln(ka/ke)/(ka-ke) = ln(0.5)/(-1e-8) = 6.931e7 h (not 1/ke = 5e7)
  assert.ok(Math.abs(r.tMaxH - 6.9314718e7) / 6.9314718e7 < 1e-6);
  assert.equal(computeFlipFlopCheck({ lambdaZOralPerH: 0.1, keIvPerH: 0.2, mrtOralH: 5, mrtIvH: 8 }).ok, false);
});

check("unvalidated-input refusals (lambda, species, SV slope, TI order)", () => {
  assert.equal(computeSPhaseTransit({ relativeMovement: 0.75, labelingTimeHr: 4, labelingIndex: 0.32, lambdaFactor: -1 }).ok, false);
  assert.equal(computeFdaHedMrsd({ species: "toString" as "mouse", noaelMgKg: 10 }).ok, false);
  assert.equal(computeSternVolmer({ points: [{ qM: 0, f0OverF: 2 }, { qM: 0.01, f0OverF: 1.5 }, { qM: 0.02, f0OverF: 1 }] }).ok, false);
  assert.equal(computeTiCsf({ td50: 100, ed50: 10, td01: 200, ed99: 50 }).ok, false);
  assert.equal(computeLogDAtPh({ logP: 2, pka: 9, pkaBase: 4, ph: 7.4, ionClass: "zwitterion" }).ok, false);
  assert.equal(computePlasmidCopy({ ng: 100, lengthBp: 5000.5 }).ok, false);
});

check("LELP null (not NaN) when LE <= 0; poly-Arg pI labelled >14", () => {
  const le = computeLigandEfficiency({ ic50Nm: 2e9, heavyAtomCount: 20, cLogP: 3 });
  assert.ok(le.ok && le.lelp === null);
  const pi = computePeptideChargePi({ sequence: "R".repeat(40) });
  assert.ok(pi.ok && pi.tableData.rows.some((row) => row[1] === ">14.00"));
});

check("overflow guards (qPCR slope~0, ELISA dilution, ChIP fold)", () => {
  assert.equal(computeQpcrEfficiency({ slope: -0.001 }).ok, false);
  assert.equal(computeElisaBackcalc({ bottom: 0, top: 1, ec50: 1e308, hill: 1, signals: [0.5], dilutionFactor: 10 }).ok, false);
  assert.equal(computeChipFoldEnrichment({ ctIp: 1, ctIgg: 2000 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
