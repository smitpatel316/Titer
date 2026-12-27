import assert from "node:assert/strict";
import {
  computeAavQpcrTiter,
  computeInVivoDose,
  computeLentivirusFacsTiter,
} from "../src/lib/viral-vector-titer";

// Check 1: AAV ssAAV vs scAAV exact factor of 2
const ss = computeAavQpcrTiter({
  copiesPerReaction: 1e6,
  templateVolUl: 5,
  dilutionFactor: 1000,
  genomeType: "ssAAV",
});
const sc = computeAavQpcrTiter({
  copiesPerReaction: 1e6,
  templateVolUl: 5,
  dilutionFactor: 1000,
  genomeType: "scAAV",
});
assert.equal(ss.ok, true);
assert.equal(sc.ok, true);
assert.ok(Math.abs(ss.vgPerMl - 4e11) < 1e-3);
assert.ok(Math.abs(sc.vgPerMl - 2e11) < 1e-3);

// Check 2: Lentivirus Poisson vs linear MOI correction & warning > 20%
const lLow = computeLentivirusFacsTiter({
  cellsSeeded: 1e5,
  percentPositive: 10,
  virusVolUl: 10,
  dilutionFactor: 10,
});
const lHigh = computeLentivirusFacsTiter({
  cellsSeeded: 1e5,
  percentPositive: 50,
  virusVolUl: 10,
  dilutionFactor: 10,
});
assert.equal(lLow.ok, true);
assert.equal(lHigh.ok, true);
assert.equal(lLow.highMoiWarning, false);
assert.equal(lHigh.highMoiWarning, true);
assert.ok(lHigh.tuMlPoisson > lHigh.tuMlLinear);

// Check 3: In vivo dosing volume exact + validation guards
// 1e13 vg/kg * 0.025 kg = 2.5e11 vg / 1e13 vg/mL = 0.025 mL = 25 uL per mouse
const d = computeInVivoDose({
  targetVgPerKg: 1e13,
  animalWeightG: 25,
  stockVgPerMl: 1e13,
  animals: 6,
});
assert.equal(d.ok, true);
assert.ok(Math.abs(d.volPerAnimalUl - 25) < 1e-9);
assert.ok(Math.abs(d.totalVolUl - 150) < 1e-9);

assert.equal(
  computeLentivirusFacsTiter({
    cellsSeeded: 1e5,
    percentPositive: 100,
    virusVolUl: 10,
    dilutionFactor: 1,
  }).ok,
  false,
);
assert.equal(
  computeAavQpcrTiter({
    copiesPerReaction: 0,
    templateVolUl: 5,
    dilutionFactor: 1000,
    genomeType: "ssAAV",
  }).ok,
  false,
);

console.log("viral-vector-titer: 3/3 checks passed");
