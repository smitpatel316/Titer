import assert from "node:assert/strict";
import {
  computeChromatinInputScale,
  computeShearingYieldCheck,
  computeSonicationCycles,
} from "../src/lib/chromatin-sonication-shearing-calc";

const sc = computeSonicationCycles({ cycles: 10, onSec: 30, offSec: 30, powerW: 15 });
assert.ok(sc.ok && sc.totalOnSec === 300 && sc.totalEnergyJ === 4500);

const ci = computeChromatinInputScale({ targetDnaUg: 30, dnaPerMillionCellsUg: 6, lysisUlPerMillionCells: 100 });
assert.ok(ci.ok && Math.abs(ci.cellsNeeded - 5e6) < 1e-3 && Math.abs(ci.lysisVolUl - 500) < 1e-6);

const sy = computeShearingYieldCheck({ elutedConcNgUl: 200, elutedVolUl: 50, inputDnaUg: 20, modalSizeBp: 250 });
assert.ok(sy.ok && Math.abs(sy.recoveryPct - 50) < 1e-6 && sy.sizePass);
assert.ok(!computeSonicationCycles({ cycles: 0 }).ok);
console.log("1/1 chromatin-sonication-shearing-calc tests passed.");
