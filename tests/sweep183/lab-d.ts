// Sweep 183 lane D pins (lab fix correctness). UNRUN by lane author
// (code-reading only); coordinator gate must execute:
//   node --import tsx tests/sweep183/lab-d.ts
import assert from "node:assert/strict";
import { computeBrothMicrodilution, computeFiciSynergy } from "../../src/lib/antimicrobial-mic-fic";
import { parseScatchardRows } from "../../src/lib/radioligand-binding-calc";
import { computePurificationTable } from "../../src/lib/protein-purification-table";
import { computeItcThermo } from "../../src/lib/itc-thermodynamics-calc";
import { computeAavQpcrTiter } from "../../src/lib/viral-vector-titer";
import { computeExponentialFeed, computeOsmolalityBalance } from "../../src/lib/fed-batch-bioreactor-calc";
import { computeRareMutationFa, computeDdpcrConcentration } from "../../src/lib/ddpcr-poisson-calc";
import { computeHicWeightedDar, computeConjugationReaction } from "../../src/lib/adc-dar-calculator";
import { computeHelixScholtzBaldwin } from "../../src/lib/cd-ellipticity-calc";
import { computeGrowthTgi, computeMatrigelDomes } from "../../src/lib/organoid-spheroid-calc";
import { computeSequencingBudget } from "../../src/lib/single-cell-depth-calc";
import { computeSsmd } from "../../src/lib/hts-zprime-ssmd";
import { computeGibsonAssembly } from "../../src/lib/gibson-assembly-calc";
import { computeGmtCohort } from "../../src/lib/immunology-elisa-titer";
import { parseMolecularFormula, computeIsotopePattern } from "../../src/lib/mass-spec-isotopes";
import { fitAndInterpolateElisa4pl } from "../../src/lib/elisa-standard-curve";
import { fitArrhenius } from "../../src/lib/biophysics-thermo";
import { computeClonalScreening } from "../../src/lib/crispr-editing-calc";
import { computePostThawRecovery } from "../../src/lib/cryo-lyo-formulation";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// Sweep-181 broth halving ignored the serial-transfer volume: top well
// starts with a full final-well volume of 2x stock.
check("broth 2x stock covers transfer + inoculum (330 uL, not 165)", () => {
  const r = computeBrothMicrodilution({ topConcUgMl: 64, steps: 8, replicates: 3 });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.totalStock2xVolUl - 330) < 1e-9);
  assert.equal(computeFiciSynergy({ micAAlone: 1e-308, micACombo: 1e308, micBAlone: 8, micBCombo: 2 }).ok, false);
});

// Radioligand parser was missed by the sweep-181 header class fix.
check("scatchard parser does not swallow corrupt first row", () => {
  assert.equal(parseScatchardRows("1, bad, 1\n2, 12, 1\n3, 13, 1").ok, false);
  assert.equal(parseScatchardRows("free, total, nsb\n1, 10, 1\n2, 12, 1").ok, true);
});

// Zero-concentration blank wash sibling of zero-activity fix; warnings export.
check("purification zero-conc zero-activity step; warnings in table", () => {
  const r = computePurificationTable("Crude, 100, 10, 20\nWash, 90, 0, 0\nAffinity, 10, 4, 300");
  assert.ok(r.ok);
  assert.equal(r.steps[1].specActUMg, 0);
  assert.equal(r.steps[1].yieldPct, 0);
  assert.ok(r.tableData.rows.some((row) => String(row[0]) === "Warning"));
  assert.equal(computePurificationTable("Crude, 100, 10, 20\nWash, 90, 0, 5").ok, false);
  assert.equal(computePurificationTable("Crude, 100, 0, 20\nAffinity, 10, 4, 120").ok, false);
});

// Both-opposed ITC is Neither, not Mixed.
check("itc both-opposed signature", () => {
  const kdForDg = (dg: number) => Math.exp(dg / (8.314462618e-3 * 298.15)) * 1e9;
  const r = computeItcThermo({ kdNm: kdForDg(20), deltaHKjMol: 10, tempC: 25 });
  assert.ok(r.ok);
  assert.equal(r.drivingForce, "Neither (both opposed)");
});

// Runtime enum sibling of HTS direction.
check("aav genomeType validated", () => {
  // @ts-expect-error runtime enum validation
  assert.equal(computeAavQpcrTiter({ copiesPerReaction: 1e6, templateVolUl: 2, dilutionFactor: 100, genomeType: "dsAAV" }).ok, false);
});

// Finite-guard completion.
check("fed-batch/ddpcr/adc/hts overflow refusals, rare FA scale-safe", () => {
  assert.equal(computeExponentialFeed({ x0GL: 1e308, v0L: 1, muPerHr: 0.1, yieldGPerG: 1, feedConcGL: 1, durationHr: 100 }).ok, false);
  assert.equal(computeOsmolalityBalance({ cultureVolL: 1e308, cultureOsm: 1e308, feedVolL: 1, feedOsm: 300 }).ok, false);
  assert.equal(computeDdpcrConcentration({ positiveDroplets: 10, totalDroplets: 20000, dropletVolNl: 1e-308, dilutionFactor: 1e308 }).ok, false);
  const fa = computeRareMutationFa({ mutantCopiesUl: 1e308, wtCopiesUl: 1e308 });
  assert.ok(fa.ok);
  assert.ok(Math.abs(fa.fractionalAbundancePct - 50) < 1e-9);
  assert.equal(computeHicWeightedDar([{ darState: 2.5, areaPct: 50 }, { darState: 4, areaPct: 50 }]).ok, false);
  // Payload stock exactly filling final volume = 100% DMSO, no mAb room.
  assert.equal(computeConjugationReaction({ mabMassMg: 15, payloadEquiv: 1, payloadStockMm: 0.1, reactionVolMl: 1 }).ok, false);
  assert.equal(computeSsmd([1.7e308, -1.7e308, 1.7e308], [1, 2, 3]).ok, false);
});

check("cd absolute zero, organoid zero treated, integer siblings", () => {
  assert.equal(computeHelixScholtzBaldwin({ mre222: -20000, nResidues: 100, tempC: -300 }).ok, false);
  const tgi = computeGrowthTgi({ treatedV0: 100, treatedVf: 0, controlV0: 100, controlVf: 400, days: 7 });
  assert.ok(tgi.ok);
  assert.ok(Math.abs(tgi.tgiPct - 100 * (1 + 100 / 300)) < 1e-9);
  assert.equal(computeMatrigelDomes({ domes: 10, domeVolUl: 50, organoidsPerDome: 2.5 }).ok, false);
  assert.equal(computeSequencingBudget({ recoveredCells: 10000.5, readsPerCell: 20000 }).ok, false);
});

check("missing-array inputs error instead of throwing", () => {
  // @ts-expect-error runtime shape validation
  assert.equal(computeGibsonAssembly({ vectorBp: 5000, vectorNg: 100, molarRatio: 2 }).ok, false);
  // @ts-expect-error runtime shape validation
  assert.equal(computeGmtCohort({}).ok, false);
  // @ts-expect-error runtime shape validation
  assert.equal(parseMolecularFormula(undefined).ok, false);
  assert.equal(computeIsotopePattern("C" + "9".repeat(400)).ok, false);
});

// Gate b-sign flip removed decreasing (competitive) ELISA coverage; pin it
// with the correctly-oriented exact curve (a > d, b > 0, zero signal = a).
check("elisa decreasing competitive curve recovers EC50", () => {
  const yOf = (x: number) => 0.08 + (2.5 - 0.08) / (1 + (x / 50) ** 1.1);
  const standards = [0, 1, 5, 20, 50, 200, 1000].map((c) => ({
    concentration: c,
    signals: [yOf(c), yOf(c)],
  }));
  const res = fitAndInterpolateElisa4pl(standards, [{ sample: "U1", group: "G", signals: [yOf(50)] }]);
  assert.ok(!("error" in res));
  if (!("error" in res)) {
    assert.ok(Math.abs(res.params.c - 50) < 1, `EC50=${res.params.c}`);
    assert.equal(res.unknowns[0].status, "in-range");
    assert.ok(res.unknowns[0].rawConc !== null && Math.abs(res.unknowns[0].rawConc - 50) < 2);
  }
});

check("arrhenius A/Q10 underflow, clonal tiny p, post-thaw >100 note", () => {
  // Steeply falling rate vs T underflows A and Q10 to exactly 0.
  const vh = fitArrhenius([
    { tempC: 10, rateK: 1e300 },
    { tempC: 40, rateK: 1e-300 },
  ]);
  assert.ok("error" in vh);
  const cl = computeClonalScreening({ targetClonePct: 1e-12, confidencePct: 95 });
  assert.ok(cl.ok);
  assert.ok(Number.isFinite(cl.clonesRequired) && cl.clonesRequired > 1e12);
  const pt = computePostThawRecovery({ cellsFrozen: 100, cellsRecovered: 150, viabilityPct: 90 });
  assert.ok(pt.ok);
  assert.ok(pt.tableData.rows.some((r) => String(r[2]).includes("WARNING")));
});

console.log(`sweep183 lab-d: ${passed} checks passed`);
