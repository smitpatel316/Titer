import assert from "node:assert/strict";
import {
  analyzeCalibrationBrier,
  parseCalibrationRows,
  type CalibrationObs,
} from "../src/stats/column/calibration-brier-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

const WELL_CAL: CalibrationObs[] = [
  { y: 0, p: 0.05 }, { y: 0, p: 0.08 }, { y: 0, p: 0.1 }, { y: 0, p: 0.15 }, { y: 0, p: 0.18 },
  { y: 0, p: 0.22 }, { y: 1, p: 0.25 }, { y: 0, p: 0.3 }, { y: 0, p: 0.35 }, { y: 0, p: 0.42 },
  { y: 1, p: 0.5 }, { y: 1, p: 0.58 }, { y: 1, p: 0.65 }, { y: 0, p: 0.72 }, { y: 1, p: 0.78 },
  { y: 1, p: 0.82 }, { y: 1, p: 0.86 }, { y: 1, p: 0.9 }, { y: 1, p: 0.93 }, { y: 1, p: 0.96 },
];

check("well-calibrated risk model yields high Brier skill and passes Spiegelhalter/HL", () => {
  const res = analyzeCalibrationBrier({ rows: WELL_CAL, nBins: 5 });
  assert.ok(res.ok);
  assert.ok(res.brierSkill > 0.2);
  assert.ok(res.pSpiegel > 0.2);
  assert.ok(Math.abs(res.citl) < 0.5);
  assert.equal(res.calibrated, true);
});

check("severely miscalibrated predictions trigger pSpiegel < 0.01 and negative Brier skill", () => {
  const bad: CalibrationObs[] = WELL_CAL.map((r) => ({ y: r.y, p: 1 - r.p }));
  const res = analyzeCalibrationBrier({ rows: bad, nBins: 5 });
  assert.ok(res.ok);
  assert.ok(res.pSpiegel < 0.01);
  assert.ok(res.brierSkill < 0);
  assert.ok(res.ece > 0.25);
  assert.equal(res.calibrated, false);
});

check("rejects out-of-range probabilities, non-binary outcomes, all-zero y, and <10 rows", () => {
  assert.equal(parseCalibrationRows("0, -0.1\n1, 0.5\n0, 0.2\n1, 0.8\n0, 0.3\n1, 0.7\n0, 0.4\n1, 0.6\n0, 0.1\n1, 0.9").ok, false);
  assert.equal(parseCalibrationRows("2, 0.5\n1, 0.5\n0, 0.2\n1, 0.8\n0, 0.3\n1, 0.7\n0, 0.4\n1, 0.6\n0, 0.1\n1, 0.9").ok, false);
  const allZero: CalibrationObs[] = Array.from({ length: 10 }, (_, i) => ({ y: 0, p: 0.1 + i * 0.05 }));
  assert.equal(analyzeCalibrationBrier({ rows: allZero }).ok, false);
  assert.equal(analyzeCalibrationBrier({ rows: WELL_CAL.slice(0, 9) }).ok, false);
});

console.log(`calibration-brier-suite: ${passed} passed`);
