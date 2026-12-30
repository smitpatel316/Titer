import assert from "node:assert/strict";
import {
  computePfgeAgarosePlugCells,
  computePfgeFieldGradient,
  computePfgeSwitchTime,
  parseStrictFinite,
} from "../src/lib/pulse-field-gel-pfge-calc";

assert.equal(parseStrictFinite("40"), 40);
assert.equal(parseStrictFinite(""), null);
const sw = computePfgeSwitchTime({ minSizeKb: 40, maxSizeKb: 600 });
assert.ok(sw.ok && Math.abs(sw.initialSwitchSec - 2.2) < 1e-9 && Math.abs(sw.finalSwitchSec - 33) < 1e-9);
const pl = computePfgeAgarosePlugCells({ plugVolUl: 100, targetCellsPerPlug: 1e8, stockConcCellsMl: 1e9 });
assert.ok(pl.ok && pl.cellSuspUl === 50 && pl.agaroseUl === 50);
const fl = computePfgeFieldGradient({ targetGradientVCm: 6, electrodeGapCm: 30 });
assert.ok(fl.ok && fl.voltageV === 180);
assert.ok(!computePfgeSwitchTime({ minSizeKb: 600, maxSizeKb: 40 }).ok);
assert.ok(!computePfgeFieldGradient({ targetGradientVCm: 20 }).ok);
console.log("1/1 pulse-field-gel-pfge-calc tests passed.");
