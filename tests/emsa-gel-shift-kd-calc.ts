import assert from "node:assert/strict";
import {
  computeEmsaApparentKdHill,
  computeEmsaBoundFraction,
  computeEmsaPolyDidcMix,
  parseStrictFinite,
} from "../src/lib/emsa-gel-shift-kd-calc";

assert.equal(parseStrictFinite("600"), 600);
assert.equal(parseStrictFinite(""), null);
const b = computeEmsaBoundFraction({ shiftedIntensity: 600, freeIntensity: 400 });
assert.ok(b.ok && Math.abs(b.fractionBound - 0.6) < 1e-9);
const kd = computeEmsaApparentKdHill({ proteinNm: 30, fractionBound: 0.6, hillN: 1 });
assert.ok(kd.ok && Math.abs(kd.apparentKdNm - 20) < 1e-9);
const pm = computeEmsaPolyDidcMix({ nLanes: 10, polyPerLaneUg: 1, stockMgMl: 1 });
assert.ok(pm.ok && Math.abs(pm.polyDidcUl - 11) < 1e-9);
assert.ok(!computeEmsaBoundFraction({ shiftedIntensity: 0, freeIntensity: 0 }).ok);
assert.ok(!computeEmsaApparentKdHill({ proteinNm: 30, fractionBound: 1 }).ok);
console.log("1/1 emsa-gel-shift-kd-calc tests passed.");
