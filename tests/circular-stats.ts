import assert from "node:assert/strict";
import { runCircularStats } from "../src/stats/column/circular-stats";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("wrap-around angles around 0°/360° yield circular mean ≈ 0° and directed Rayleigh test", () => {
  const res = runCircularStats([350, 355, 0, 5, 10], { unit: "degrees" });
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.meanDeg) < 1e-6);
  assert.ok(res.rBar > 0.99);
  assert.ok(res.rayleighP < 0.01);
  assert.equal(res.directed, true);
});

check("uniform 8-point circle yields R̄ ≈ 0 and Rayleigh p ≈ 1", () => {
  const res = runCircularStats([0, 45, 90, 135, 180, 225, 270, 315], { unit: "degrees" });
  assert.ok(!("error" in res));
  assert.ok(res.rBar < 1e-12);
  assert.ok(res.rayleighP > 0.99);
  assert.equal(res.directed, false);
});

check("hours24 circadian wrap-around, V-test, Watson-Williams, and error guard", () => {
  const circadian = runCircularStats([23, 0, 1], { unit: "hours24", expectedAngle: 0 });
  assert.ok(!("error" in circadian));
  assert.ok(Math.abs(circadian.meanHours24) < 1e-6);
  assert.ok(circadian.vTest !== null && circadian.vTest.pValue < 0.05);

  const ww = runCircularStats([355, 0, 5, 2, 358], {
    unit: "degrees",
    compareAngles: [85, 90, 95, 88, 92],
  });
  assert.ok(!("error" in ww));
  assert.ok(ww.watsonWilliams !== null && ww.watsonWilliams.significant === true);

  assert.ok("error" in runCircularStats([0, 90]));
});

console.log(`circular-stats: ${passed} passed`);
