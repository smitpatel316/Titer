// Sweep 181 Lane E pins (UNRUN by lane; gate runs them).
import assert from "node:assert/strict";
import { computeChannelShear } from "../../src/lib/microfluidics-rheology-calc";
import { computeSpheroidVolume, computeMatrigelDomes } from "../../src/lib/organoid-spheroid-calc";
import { computeCaptureDoublets } from "../../src/lib/single-cell-depth-calc";
import { parseMolecularFormula, computeIsotopePattern } from "../../src/lib/mass-spec-isotopes";
import { computeScatchardLinear, parseScatchardRows } from "../../src/lib/radioligand-binding-calc";
import { computeAntibodyMasterMix } from "../../src/lib/spectral-flow-panel-calc";
import { computeInVivoDose } from "../../src/lib/viral-vector-titer";

// Shear is invariant under swapping width/height (gap = smaller dimension).
const a = computeChannelShear({ widthUm: 1000, heightUm: 100, flowRateUlMin: 60, viscosityCp: 1 });
const b = computeChannelShear({ widthUm: 100, heightUm: 1000, flowRateUlMin: 60, viscosityCp: 1 });
assert.ok(a.ok && b.ok);
assert.ok(Math.abs(a.tauPa - b.tauPa) < 1e-12);

// Spheroid volume invariant under L/W swap; aspect = major/minor.
const s1 = computeSpheroidVolume({ lengthUm: 200, widthUm: 100 });
const s2 = computeSpheroidVolume({ lengthUm: 100, widthUm: 200 });
assert.ok(s1.ok && s2.ok);
assert.ok(Math.abs(s1.volumeNl - s2.volumeNl) < 1e-12);
assert.equal(s2.aspectRatio, 2);
assert.equal(computeMatrigelDomes({ domes: 2.5, domeVolUl: 50, organoidsPerDome: 100 }).ok, false);

// Doublet linear model must not report >=100%.
assert.equal(computeCaptureDoublets({ targetRecoveredCells: 200000, doubletRatePer1kPct: 0.8 }).ok, false);
assert.equal(computeCaptureDoublets({ targetRecoveredCells: 10000.5 }).ok, false);

// DBE: tetramethylsilane C4H12Si = 0; sodium acetate C2H3NaO2 = 1.
const tms = parseMolecularFormula("C4H12Si");
assert.ok(tms.ok); assert.equal(tms.dbe, 0);
const naAc = parseMolecularFormula("C2H3NaO2");
assert.ok(naAc.ok); assert.equal(naAc.dbe, 1);
// Isotope M+1 includes 2H/17O: caffeine M+1 > carbon-only estimate 8*1.0816%.
const iso = computeIsotopePattern("C8H10N4O2");
assert.ok(iso.ok); assert.ok(iso.m1Pct > 8 * 1.0816 + 4 * 0.369);

// Scatchard at tiny fmol scale is valid (no absolute sxx threshold);
// exact line B/F = (10 - B)/2 => Kd=2, Bmax=10, scaled by 1e-7.
const pts = [2, 4, 6].map((B) => ({ freeNm: 2, totalBoundFmol: B * 1e-7 + 1e-7, nsbFmol: 1e-7 }));
// free values must vary for a real line; use F = Kd*B/(Bmax-B)
const pts2 = [2, 5, 8].map((B) => ({ freeNm: (2 * B) / (10 - B), totalBoundFmol: B * 1e-7, nsbFmol: 0 }));
void pts;
const sc = computeScatchardLinear(pts2);
assert.ok(sc.ok); assert.ok(Math.abs(sc.kdNm - 2) < 1e-9);
assert.equal(parseScatchardRows("1, 10, 1, 99\n2, 12, 1\n3, 13, 1").ok, false);

// Integer counts.
assert.equal(computeAntibodyMasterMix({ samples: 2.5, volumePerTestUl: 100, abVolPerTestUl: 5 }).ok, false);
assert.equal(computeInVivoDose({ targetVgPerKg: 1e13, animalWeightG: 25, stockVgPerMl: 1e13, animals: 2.5 }).ok, false);
console.log("sweep181 lab-e: passed");
