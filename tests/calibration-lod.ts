import assert from "node:assert/strict";
import { analyzeCalibrationCurve } from "../src/stats/xy/calibration-lod";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("unweighted calibration computes exact slope, intercept, ICH LOD/LOQ, and unknown CI", () => {
  const stds = [
    { conc: 0, response: 1.0 },
    { conc: 10, response: 21.0 },
    { conc: 20, response: 41.0 },
    { conc: 50, response: 101.0 },
    { conc: 100, response: 201.0 },
  ];
  const res = analyzeCalibrationCurve(stds, {
    weighting: "none",
    blankSd: 0.4,
    unknownResponse: 61.0,
  });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.slope - 2.0) < 1e-9);
  assert.ok(Math.abs(res.intercept - 1.0) < 1e-9);
  assert.ok(Math.abs(res.lod - (3.3 * 0.4) / 2) < 1e-9);
  assert.ok(Math.abs(res.loq - (10 * 0.4) / 2) < 1e-9);
  assert.ok(Math.abs((res.unknownConc ?? 0) - 30.0) < 1e-9);
  assert.equal(res.sigmaSource, "blank-sd");
  assert.equal(res.table.columns.length, 6);
});

check("weighted 1/x and 1/x2 fit cleanly and reject zero concentration", () => {
  const pos = [
    { conc: 1, response: 2.1 },
    { conc: 5, response: 10.0 },
    { conc: 10, response: 20.2 },
    { conc: 50, response: 99.5 },
    { conc: 100, response: 201.0 },
  ];
  const w1 = analyzeCalibrationCurve(pos, { weighting: "1/x" });
  const w2 = analyzeCalibrationCurve(pos, { weighting: "1/x2" });
  assert.ok(!("error" in w1) && !("error" in w2));
  assert.ok(w1.rSquared > 0.999 && w2.rSquared > 0.999);

  assert.ok(
    "error" in
      analyzeCalibrationCurve([{ conc: 0, response: 0 }, ...pos], { weighting: "1/x2" }),
  );
  assert.ok("error" in analyzeCalibrationCurve(pos.slice(0, 2)));
});

console.log(`\n${passed}/2 checks passed.`);
