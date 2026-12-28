// Sweep 182 lane E pins — UNRUN (code-reading lane; gate must execute).
import assert from "node:assert/strict";
import {
  computeA280Concentration,
  computeLysisYield,
  computePurificationTable,
} from "../../src/lib/protein-purification-table";
import {
  computeGibsonAssembly,
  computeGoldenGate,
  computeT4Ligation,
} from "../../src/lib/gibson-assembly-calc";
import {
  computeItcDilution,
  computeItcThermo,
  computeWisemanC,
} from "../../src/lib/itc-thermodynamics-calc";

let passed = 0;

// 1. Mistyped first data row must error, not silently shift the baseline;
//    a genuine header row is still skipped.
assert.equal(
  computePurificationTable("Crude, 100 mL, 10, 20\nAffinity, 10, 4, 120").ok,
  false,
);
const withHeader = computePurificationTable(
  "Step, Vol(mL), Conc(mg/mL), Activity(U/mL)\nCrude, 100, 10, 20\nAffinity, 10, 4, 120",
);
assert.equal(withHeader.ok, true);
if (withHeader.ok) assert.equal(withHeader.steps.length, 2);
passed++;

// 2. Zero-activity non-baseline step (flow-through) is valid; zero baseline
//    activity and zero lysis target handling.
const ft = computePurificationTable("Crude, 100, 10, 20\nFlow-through, 90, 9, 0\nAffinity, 10, 4, 120");
assert.equal(ft.ok, true);
if (ft.ok) {
  assert.equal(ft.steps[1].yieldPct, 0);
  assert.equal(ft.steps[1].specActUMg, 0);
}
assert.equal(computePurificationTable("Crude, 100, 10, 0\nAffinity, 10, 4, 120").ok, false);
const zeroTarget = computeLysisYield({ pelletMassG: 10, mlPerGram: 5, totalTargetMg: 0, cultureVolL: 2 });
assert.equal(zeroTarget.ok, true);
if (zeroTarget.ok) assert.equal(zeroTarget.yieldMgPerL, 0);
passed++;

// 3. Yield > 100% and final fold < 1 are flagged, not silent.
const over = computePurificationTable("Crude, 100, 10, 20\nAffinity, 10, 4, 300");
assert.equal(over.ok, true);
if (over.ok) assert.ok(over.warnings.some((w) => w.includes("100%")));
const worse = computePurificationTable("Crude, 100, 10, 20\nAffinity, 10, 4, 4");
assert.equal(worse.ok, true);
if (worse.ok) assert.ok(worse.warnings.some((w) => w.includes("below 1")));
const clean = computePurificationTable("Crude, 100, 10, 20\nAffinity, 10, 4, 120");
assert.equal(clean.ok, true);
if (clean.ok) assert.deepEqual(clean.warnings, []);
passed++;

// 4. Fractional bp / injection counts refused; average insert bp may be fractional.
assert.equal(computeGibsonAssembly({ vectorBp: 5000.5, vectorNg: 100, insertBps: [800], molarRatio: 2 }).ok, false);
assert.equal(computeGibsonAssembly({ vectorBp: 5000, vectorNg: 100, insertBps: [800.5], molarRatio: 2 }).ok, false);
assert.equal(computeGoldenGate({ vectorBp: 4000.5, vectorNg: 80, nInserts: 3, avgInsertBp: 1000, molarRatio: 2 }).ok, false);
assert.equal(computeGoldenGate({ vectorBp: 4000, vectorNg: 80, nInserts: 3, avgInsertBp: 1000.5, molarRatio: 2 }).ok, true);
assert.equal(computeT4Ligation({ vectorBp: 5000, vectorNg: 50, insertBp: 1000.5, molarRatio: 3 }).ok, false);
assert.equal(
  computeItcDilution({ cellVolUl: 200, injVolUl: 2, nInj: 20.5, cellConcUm: 20, syringeConcUm: 200 }).ok,
  false,
);
passed++;

// 5. Driving-force symmetry: entropy-opposed (dH<0, -TdS>0, net dG>0) is
//    enthalpy-driven, mirroring enthalpy-opposed entropy-driven.
const kdForDg = (dg: number) => Math.exp(dg / (8.314462618e-3 * 298.15)) * 1e9; // nM
const entOpp = computeItcThermo({ kdNm: kdForDg(20), deltaHKjMol: -10, tempC: 25 });
assert.equal(entOpp.ok, true);
if (entOpp.ok) assert.equal(entOpp.drivingForce, "Enthalpy-driven");
const enthOpp = computeItcThermo({ kdNm: kdForDg(20), deltaHKjMol: 30, tempC: 25 });
assert.equal(enthOpp.ok, true);
if (enthOpp.ok) assert.equal(enthOpp.drivingForce, "Entropy-driven");
passed++;

// 6. ITC total injected volume beyond cell volume refused.
assert.equal(
  computeItcDilution({ cellVolUl: 200, injVolUl: 20, nInj: 20, cellConcUm: 20, syringeConcUm: 200 }).ok,
  false,
);
passed++;

// 7. Overflow/underflow must refuse, not leak Infinity/NaN with ok:true.
assert.equal(computePurificationTable("Crude, 1e308, 10, 20\nAffinity, 10, 4, 120").ok, false);
assert.equal(computeLysisYield({ pelletMassG: 1e308, mlPerGram: 5, totalTargetMg: 40, cultureVolL: 2 }).ok, false);
assert.equal(
  computeA280Concentration({ a280: 1e308, a260: 0, dilutionFactor: 10, e01Pct: 1, pathCm: 1, mwKda: 50 }).ok,
  false,
);
assert.equal(computeGibsonAssembly({ vectorBp: 5000, vectorNg: 1e308, insertBps: [800], molarRatio: 10 }).ok, false);
assert.equal(computeGoldenGate({ vectorBp: 4000, vectorNg: 1e308, nInserts: 3, avgInsertBp: 1000, molarRatio: 2 }).ok, false);
assert.equal(computeT4Ligation({ vectorBp: 5000, vectorNg: 1.7e308, insertBp: 1000, molarRatio: 3 }).ok, false);
assert.equal(computeItcThermo({ kdNm: 5e-324, deltaHKjMol: -40, tempC: 25 }).ok, false);
assert.equal(computeWisemanC({ stoichiometryN: 1, cellConcUm: 1e308, kdUm: 1e-308 }).ok, false);
assert.equal(
  computeItcDilution({ cellVolUl: 200, injVolUl: 2, nInj: 20, cellConcUm: 20, syringeConcUm: 1e308 }).ok,
  false,
);
passed++;

console.log(`sweep182 lab-e: ${passed}/7 checks passed`);
