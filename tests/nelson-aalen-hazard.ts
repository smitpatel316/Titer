/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeNelsonAalen,
  parseHazardSurvivalText,
} from "../src/stats/survival/nelson-aalen-hazard";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact Nelson-Aalen cumulative hazard, Aalen variance, and Fleming-Harrington S(t)", () => {
  const parsed = parseHazardSurvivalText("time,event\n2,1\n4,0\n5,1\n7,1\n9,0\n11,1");
  assert.ok(parsed.ok);
  const res = computeNelsonAalen({ rows: parsed.rows, horizon: 6 });
  assert.ok(res.ok);
  assert.equal(res.totalSubjects, 6);
  assert.equal(res.totalEvents, 4);
  // t=2: 1/6; t=5: 1/6 + 1/4; t=7: + 1/3; t=11: + 1/1
  const h1 = 1 / 6;
  const h2 = h1 + 1 / 4;
  const h3 = h2 + 1 / 3;
  const h4 = h3 + 1;
  assert.ok(Math.abs(res.steps[0].cumHazard - h1) < 1e-12);
  assert.ok(Math.abs(res.steps[1].cumHazard - h2) < 1e-12);
  assert.ok(Math.abs(res.steps[2].cumHazard - h3) < 1e-12);
  assert.ok(Math.abs(res.finalCumHazard - h4) < 1e-12);
  assert.ok(Math.abs(res.finalSurvivalFh - Math.exp(-h4)) < 1e-12);
  assert.ok(res.horizonCumHazard !== null && Math.abs(res.horizonCumHazard - h2) < 1e-12);
  assert.ok(res.steps[0].ciLowH < h1 && res.steps[0].ciHighH > h1);
});

check("rejects all-censored data, bad event indicator, and corrupt row 0", () => {
  const noEvents = computeNelsonAalen({
    rows: [
      { time: 1, event: 0 },
      { time: 2, event: 0 },
    ],
  });
  assert.ok(!noEvents.ok && noEvents.error.includes("At least 1 event"));

  const badEv = parseHazardSurvivalText("1,2\n3,1");
  assert.ok(!badEv.ok);

  const nanRow0 = parseHazardSurvivalText("NaN,1\n2,1\n3,0");
  assert.ok(!nanRow0.ok);
});

console.log(`\n${passed}/${passed} checks passed.`);
