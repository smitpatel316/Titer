import assert from "node:assert/strict";
import {
  computeSecCalibration,
  computeSecLoading,
  computeSecResolution,
  parseSecStandardsText,
} from "../src/lib/sec-mw-calibration-calc";

// 1. Calibration recovers standard MW accurately
const stds = [
  { veMl: 9.5, mwKda: 669 },
  { veMl: 11.0, mwKda: 440 },
  { veMl: 13.0, mwKda: 158 },
  { veMl: 15.0, mwKda: 44 },
  { veMl: 17.5, mwKda: 13.7 },
];
const cal = computeSecCalibration({
  voidVolMl: 8,
  totalVolMl: 24,
  standards: stds,
  unknownVeMl: 13,
  monomerMwKda: 79,
});
assert.equal(cal.ok, true);
assert.ok(cal.r2 > 0.96);
assert.ok(cal.slope < 0);
assert.ok(Math.abs(cal.unknownKav - 5 / 16) < 1e-12);
assert.ok(cal.oligomerRatio !== null && cal.oligomerRatio > 1.5);
assert.equal(computeSecCalibration({ voidVolMl: 24, totalVolMl: 8, standards: stds, unknownVeMl: 13 }).ok, false);

// 2. USP resolution & selectivity
const rs = computeSecResolution({ ve1Ml: 12, w1Ml: 1, ve2Ml: 14, w2Ml: 1, voidVolMl: 8, totalVolMl: 24 });
assert.equal(rs.ok, true);
assert.ok(Math.abs(rs.resolution - 2.0) < 1e-12);
assert.equal(rs.baselineSeparated, true);
assert.ok(Math.abs(rs.selectivity - 1.5) < 1e-12);

// 3. Column loading & parser
const load = computeSecLoading({ diameterMm: 10, heightCm: 30, flowRateMlMin: 0.5 });
assert.equal(load.ok, true);
assert.ok(Math.abs(load.columnVolMl - Math.PI * 0.25 * 30) < 1e-9);
assert.ok(Math.abs(load.analyticalLoadMl - 0.02 * load.columnVolMl) < 1e-9);
assert.equal(parseSecStandardsText("Ve, MW\n9.5, 669\n11, 440\n13, 158").ok, true);
assert.equal(parseSecStandardsText("NaN, 669\n11, 440\n13, 158").ok, false);

console.log("sec-mw-calibration-calc: 3/3 checks passed");
