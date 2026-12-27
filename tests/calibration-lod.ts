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


// Sweep 178 B2/B3 pins (hand-computed; panel-default standards).
check("B2/B3: weighted LOD/LOQ are unit-invariant and unknown CI uses 1/w0", () => {
  const stds = [
    { conc: 1, response: 2.1 },
    { conc: 5, response: 10.0 },
    { conc: 10, response: 20.3 },
    { conc: 50, response: 99.8 },
    { conc: 100, response: 200.5 },
  ];
  const w1 = analyzeCalibrationCurve(stds, { weighting: "1/x", unknownResponse: 50.2 });
  const w2 = analyzeCalibrationCurve(stds, { weighting: "1/x2", unknownResponse: 50.2 });
  assert.ok(!("error" in w1) && !("error" in w2));
  // Normalized-weight syx: 1/x syx=0.1068132829, slope=2.0014097456.
  assert.ok(Math.abs(w1.lod - 0.1761177761) < 1e-9);
  assert.ok(Math.abs(w1.loq - 0.5336902306) < 1e-9);
  assert.ok(Math.abs(w2.lod - 0.0605069731) < 1e-9);
  // Same standards with conc / 1000 (unit change only): LOD must scale /1000.
  const scaled = analyzeCalibrationCurve(
    stds.map((s) => ({ conc: s.conc / 1000, response: s.response })),
    { weighting: "1/x" },
  );
  assert.ok(!("error" in scaled));
  assert.ok(Math.abs(scaled.lod * 1000 - w1.lod) < 1e-9);
  // B3: 1/w0 prediction interval (t_{0.975,3}=3.1824463), not the old 1.
  assert.ok(Math.abs((w1.unknownCiLow ?? 0) - 24.5651450453) < 1e-3);
  assert.ok(Math.abs((w1.unknownCiHigh ?? 0) - 25.5063644637) < 1e-3);
  assert.ok(Math.abs((w2.unknownCiLow ?? 0) - 24.2927101748) < 1e-3);
  assert.ok(Math.abs((w2.unknownCiHigh ?? 0) - 25.8047271265) < 1e-3);
});

check("B7: negative conc / NaN unknown error; extrapolation and below-LOD warn", () => {
  const stds = [
    { conc: 1, response: 2.1 },
    { conc: 5, response: 10.0 },
    { conc: 10, response: 20.3 },
    { conc: 50, response: 99.8 },
    { conc: 100, response: 200.5 },
  ];
  assert.ok("error" in analyzeCalibrationCurve([{ conc: -1, response: 0 }, ...stds]));
  assert.ok("error" in analyzeCalibrationCurve(stds, { unknownResponse: Number.NaN }));
  const above = analyzeCalibrationCurve(stds, { unknownResponse: 300 });
  assert.ok(!("error" in above));
  assert.ok(above.warnings.some((w) => w.includes("extrapolation")));
  const below = analyzeCalibrationCurve(stds, { unknownResponse: 0.15 });
  assert.ok(!("error" in below));
  assert.ok(below.warnings.some((w) => w.includes("below the LOD")));
  const negWeighted = analyzeCalibrationCurve(stds, {
    weighting: "1/x",
    unknownResponse: 0,
  });
  assert.ok(!("error" in negWeighted));
  assert.equal(negWeighted.unknownCiLow, null);
  assert.ok(negWeighted.warnings.some((w) => w.includes("CI omitted")));
});

check("B6: huge-but-finite standards error instead of returning NaN", () => {
  assert.ok(
    "error" in
      analyzeCalibrationCurve([
        { conc: 1e308, response: 1 },
        { conc: 1.2e308, response: 2 },
        { conc: 1.5e308, response: 3 },
      ]),
  );
});

console.log(`\n${passed}/5 checks passed.`);
