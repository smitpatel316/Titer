// Sweep 184 lane D pins (lab calcs 1). UNRUN by lane author
// (code-reading only); coordinator gate must execute:
//   node --import tsx tests/sweep184/lab-d.ts
import assert from "node:assert/strict";
import { computeMorrisonKi, computeEnzymeKcat } from "../../src/lib/enzyme-turnover-kcat-calc";
import { computeThawRecovery, computeStepwiseDilution } from "../../src/lib/freeze-thaw-osmotic-calc";
import {
  parseAnisotropyCurveText,
  computeAnisotropyPolarization,
} from "../../src/lib/fluorescence-anisotropy-calc";
import { parseIsrPairsText, computeMatrixRecovery } from "../../src/lib/lcms-matrix-recovery-calc";
import { computeS20wCorrection } from "../../src/lib/auc-sedimentation-calc";
import { computeStainingIndex } from "../../src/lib/flow-staining-spillover-calc";
import { computeMsAdducts } from "../../src/lib/maldi-ms-adduct-calc";
import { computeAustinFuMic } from "../../src/lib/in-vitro-clint-ivive-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// Morrison: IC50 = Ki(1+[S]/Km) + [E]/2 => Ki = (100-10)/(1+10/10) = 45,
// not 90 (substrate factor was missing; old test encoded 90).
check("morrison Ki divides by (1+[S]/Km)", () => {
  const m = computeMorrisonKi({ ic50Nm: 100, substrateUm: 10, kmUm: 10, enzymeNm: 20 });
  assert.ok(m.ok);
  assert.ok(m.kiMorrisonNm !== null && Math.abs(m.kiMorrisonNm - 45) < 1e-9);
  const noSub = computeMorrisonKi({ ic50Nm: 100, substrateUm: 0, kmUm: 10, enzymeNm: 20 });
  assert.ok(noSub.ok && noSub.kiMorrisonNm !== null && Math.abs(noSub.kiMorrisonNm - 90) < 1e-9);
});

// postViable is already viable: yield = 8/10 = 80%, not 90% x 80% = 72%.
check("thaw effective yield does not double-count viability", () => {
  const r = computeThawRecovery({ liveCount: 180, deadCount: 20, preViable: 10, postViable: 8 });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.effectiveYieldPct - 80) < 1e-9);
});

// Header only when BOTH columns are labels; corrupt first row errors.
check("anisotropy/ISR parsers do not swallow corrupt first row", () => {
  assert.equal(
    parseAnisotropyCurveText("bad, 0.1\n1,0.1\n2,0.1\n3,0.1\n4,0.1\n5,0.1").ok,
    false,
  );
  assert.equal(
    parseAnisotropyCurveText("protein, r\n0,0.04\n1,0.1\n2,0.12\n3,0.15\n4,0.18").ok,
    true,
  );
  assert.equal(parseIsrPairsText("bad, 11\n20,21\n30,31\n40,41").ok, false);
  assert.equal(parseIsrPairsText("orig, rep\n10,11\n20,21\n30,31\n40,41").ok, true);
});

// fb outside [0,1] exports a warning row, not a silent >100%.
check("bound fraction out of range warns in exported table", () => {
  const a = computeAnisotropyPolarization({
    iParallel: 3000, iPerp: 100, gFactor: 1, rFree: 0.04, rBound: 0.2,
  });
  assert.ok(a.ok);
  assert.ok(a.boundFraction !== null && a.boundFraction > 1);
  assert.ok(a.tableData.rows.some((row) => row[0] === "Warning"));
});

// Overflow: finite validated inputs must not export Infinity.
check("overflow results refused, not Infinity", () => {
  assert.equal(
    computeS20wCorrection({ sObsS: 1e308, bufferDensityGMl: 0.5, bufferViscCp: 1e308 }).ok,
    false,
  );
  assert.equal(
    computeStainingIndex({ posMedian: 1e308, negMedian: 0, negRsd: 1e-308 }).ok,
    false,
  );
  assert.equal(computeMsAdducts({ neutralMassDa: 1e308 }).ok, false);
  assert.equal(
    computeMatrixRecovery({ neatArea: 1e-308, postSpikeArea: 1e308, preSpikeArea: 1 }).ok,
    false,
  );
});

// toFixed zeroing: small exported values keep significant digits.
check("small values not zeroed in exported table", () => {
  const dil = computeStepwiseDilution({ c0M: 1.4, cFinalM: 1e-6, stepFactor: 2 });
  assert.ok(dil.ok);
  assert.notEqual(dil.tableData.rows[2][1], "0.0000");
  const fu = computeAustinFuMic({ logP: 8, proteinMgMl: 10 });
  assert.ok(fu.ok);
  assert.notEqual(fu.tableData.rows[0][1], "0.0000");
  const k = computeEnzymeKcat({ vmaxUmPerMin: 0.0006, enzymeNm: 10, kmUm: 5 });
  assert.ok(k.ok);
  assert.notEqual(k.tableData.rows[0][1], "0.00");
});

console.log(`sweep184 lab-d: ${passed}/6 checks passed`);
