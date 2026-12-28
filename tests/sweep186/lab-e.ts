// Sweep 186 lane E pins — UNRUN (code-reading lane; gate must execute:
//   node --import tsx tests/sweep186/lab-e.ts).
import assert from "node:assert/strict";
import { parseReleaseProfileText } from "../../src/lib/nanoparticle-encapsulation-calc";
import { parseDsfCurveText } from "../../src/lib/thermal-shift-dsf-calc";
import { parseSecStandardsText, computeSecCalibration } from "../../src/lib/sec-mw-calibration-calc";
import { computeWagnerNelson } from "../../src/lib/bioavailability-flip-flop-calc";
import { computeNucleicAcidPurity } from "../../src/lib/spectro-beer-mix-calc";
import { computePeppasReleaseKinetics } from "../../src/lib/dissolution-f2-weibull-calc";
import { parseAnisotropyCurveText, computeAnisotropyPolarization } from "../../src/lib/fluorescence-anisotropy-calc";
import { parseIsrPairsText, computeMatrixRecovery, computeLcmsCarryover } from "../../src/lib/lcms-matrix-recovery-calc";
import { computeGgReactionMasterMix, computeGgCycleEfficiencyPlan } from "../../src/lib/golden-gate-assembly-calc";
import { computeEscalationCohorts, computeMrsdSafetyMargin } from "../../src/lib/first-in-human-mabel-calc";
import { computeRedFuDilution } from "../../src/lib/plasma-protein-binding-calc";
import { computeSilacIncorporation } from "../../src/lib/silac-tmt-proteomics-calc";
import { computeHhPhSolubility } from "../../src/lib/pka-henderson-solubility-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// Header-swallow: corrupt first row errors in all three parsers the
// sweep-184 anisotropy/ISR fix missed; genuine headers still parse.
check("nano/DSF/SEC parsers do not swallow corrupt first row", () => {
  assert.equal(parseReleaseProfileText("bad,0.1\n1,0.1\n2,0.2\n4,0.3").ok, false);
  assert.equal(parseReleaseProfileText("time,frac\n1,0.1\n2,0.2\n4,0.3").ok, true);
  assert.equal(parseDsfCurveText("bad,100\n50,100\n52,200\n54,300\n56,400\n58,500\n60,600").ok, false);
  assert.equal(parseSecStandardsText("bad,100\n9.5,669\n13,158\n17.5,44").ok, false);
});

// Wagner-Nelson: 0->t_first head segment (0.5*10*0.5 = 2.5) included;
// body trapezoids sum to 52.5, tail 2.5/0.1 = 25, AUCinf = 80 exactly.
check("Wagner-Nelson AUC includes head segment", () => {
  const r = computeWagnerNelson({
    kePerH: 0.1,
    points: [
      { timeH: 0.5, concMgL: 10 },
      { timeH: 1, concMgL: 20 },
      { timeH: 2, concMgL: 10 },
      { timeH: 4, concMgL: 5 },
      { timeH: 8, concMgL: 2.5 },
    ],
  });
  assert.ok(r.ok);
  if (r.ok) {
    assert.ok(Math.abs(r.auc0Last - 55) < 1e-9, String(r.auc0Last));
    assert.ok(Math.abs(r.auc0Inf - 80) < 1e-9, String(r.auc0Inf));
  }
});

// Prototype keys must not resolve as nucleic-acid factors (NaN export).
check("nucleic-acid type prototype keys refused", () => {
  assert.equal(
    computeNucleicAcidPurity({ type: "toString" as "dsDNA", a260: 1, a280: 0.5, a230: 0.5 }).ok,
    false,
  );
  assert.equal(
    computeNucleicAcidPurity({ type: "constructor" as "dsDNA", a260: 1, a280: 0.5, a230: 0.5 }).ok,
    false,
  );
});

// Decreasing dissolution profile: n <= 0 is not Fickian release.
check("Peppas negative exponent refused", () => {
  assert.equal(
    computePeppasReleaseKinetics({ times: [1, 2, 4], pctReleased: [50, 40, 30] }).ok,
    false,
  );
});

// Tab-separated paste parses (DSF/SEC/nano/western got this in 184).
check("anisotropy/ISR parsers accept tab paste", () => {
  assert.equal(
    parseAnisotropyCurveText("protein\tr\n0\t0.04\n1\t0.1\n2\t0.12\n3\t0.15\n4\t0.18").ok,
    true,
  );
  assert.equal(parseIsrPairsText("orig\trep\n10\t11\n20\t21\n30\t31\n40\t41").ok, true);
});

// Half-specified optional pairs error instead of silently ignoring.
check("single endpoint / single IS area refused", () => {
  assert.equal(
    computeAnisotropyPolarization({ iParallel: 1000, iPerp: 500, rFree: 0.04 }).ok,
    false,
  );
  assert.equal(
    computeMatrixRecovery({ neatArea: 100, postSpikeArea: 90, preSpikeArea: 80, isNeatArea: 50 }).ok,
    false,
  );
  assert.equal(
    computeLcmsCarryover({ blankArea: 1, lloqArea: 100, isBlankArea: 1 }).ok,
    false,
  );
});

// Enum typos fail loudly (BsmBI without -v2 previously digested at 37C;
// escalation scheme typo silently used modified-Fibonacci).
check("Golden Gate enzyme / escalation scheme typos refused", () => {
  assert.equal(
    computeGgCycleEfficiencyPlan({ partCount: 4, enzymeName: "BsmBI" as "BsmBI-v2" }).ok,
    false,
  );
  assert.equal(
    computeGgReactionMasterMix({ enzymeName: "BsaI" as "BsaI-HFv2", reactionVolUl: 20, totalDnaVolUl: 5 }).ok,
    false,
  );
  assert.equal(
    computeEscalationCohorts({ startDoseMg: 0.1, cohorts: 5, scheme: "half log" as "half-log" }).ok,
    false,
  );
});

// MRSD table keeps significant digits for a small MABEL dose.
check("MRSD recommended dose not zeroed in table", () => {
  const r = computeMrsdSafetyMargin({ noaelMgKg: 10, animalKm: 12, safetyFactor: 10, mabelMgKg: 8.33e-6 });
  assert.ok(r.ok);
  if (r.ok) assert.ok(String(r.tableData.rows[2][1]).startsWith("0.000008"), String(r.tableData.rows[2][1]));
});

// QC row matches the 3-column table shape.
check("plasma QC row has 3 cells", () => {
  const r = computeRedFuDilution({ cBuffer: 120, cPlasma: 100, cInitial: 100, dilutionFactor: 2 });
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.tableData.rows.every((row) => row.length === 3));
});

// Overflow guards: finite inputs must not export NaN/Infinity.
check("SILAC / HH solubility / SEC overflow refused", () => {
  assert.equal(computeSilacIncorporation({ heavyIntensity: 1e308, lightIntensity: 1e308 }).ok, false);
  assert.equal(computeHhPhSolubility({ s0MgMl: 1e308, pKa: 14, pH: 0, ionType: "base" }).ok, false);
  assert.equal(
    computeSecCalibration({
      voidVolMl: 8,
      totalVolMl: 24,
      unknownVeMl: 9,
      standards: [
        { veMl: 9.5, mwKda: 1e308 },
        { veMl: 13, mwKda: 1e200 },
        { veMl: 17.5, mwKda: 1e100 },
      ],
    }).ok,
    false,
  );
});

console.log(`sweep186 lab-e: ${passed}/10 checks passed`);
