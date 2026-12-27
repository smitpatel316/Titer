import assert from "node:assert/strict";
import {
  analyzeLandmarkHazard,
  parseSurvivalEvents,
} from "../src/stats/survival/landmark-hazard-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact Nelson-Aalen sum and KM conditional landmark survival ratio", () => {
  const obs = [
    { time: 2, event: 1 as const },
    { time: 4, event: 0 as const },
    { time: 6, event: 1 as const },
    { time: 8, event: 1 as const },
    { time: 10, event: 0 as const },
    { time: 12, event: 1 as const },
  ];
  const res = analyzeLandmarkHazard({ obs, landmarkT1: 4, targetT2: 12 });
  assert.ok(res.ok);
  // Events: t=2 (n=6), t=6 (n=4), t=8 (n=3), t=12 (n=1)
  const expectedNa = 1 / 6 + 1 / 4 + 1 / 3 + 1 / 1;
  assert.ok(Math.abs(res.nelsonAalenT2 - expectedNa) < 1e-12);
  assert.ok(Math.abs(res.kmAtT1 - 5 / 6) < 1e-12);
  assert.ok(Math.abs(res.conditionalSurvival - res.kmAtT2 / res.kmAtT1) < 1e-12);
  assert.equal(res.nAtRiskAfterT1, 4);
});

check("exact exponential MLE and Garwood chi-square CI bracket lambda", () => {
  const obs = Array.from({ length: 10 }, (_, i) => ({
    time: i + 1,
    event: (i < 8 ? 1 : 0) as 0 | 1,
  }));
  const res = analyzeLandmarkHazard({ obs, landmarkT1: 2, targetT2: 8 });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.expRate - 8 / 55) < 1e-12);
  assert.ok(res.expRateCiLow < res.expRate && res.expRate < res.expRateCiHigh);
  assert.ok(Math.abs(res.expMedian - Math.LN2 / res.expRate) < 1e-12);
});

check("rejects invalid landmark ordering, zero events, no subjects at risk, and bad text", () => {
  const obs = [
    { time: 1, event: 1 as const },
    { time: 2, event: 0 as const },
    { time: 3, event: 1 as const },
    { time: 4, event: 0 as const },
  ];
  assert.equal(analyzeLandmarkHazard({ obs, landmarkT1: 3, targetT2: 2 }).ok, false);
  assert.equal(analyzeLandmarkHazard({ obs, landmarkT1: 5, targetT2: 10 }).ok, false);
  assert.equal(
    analyzeLandmarkHazard({ obs: obs.map((o) => ({ time: o.time, event: 0 })), landmarkT1: 1, targetT2: 3 }).ok,
    false,
  );
  assert.equal(parseSurvivalEvents("").ok, false);
  assert.equal(parseSurvivalEvents("1,2\n2,0\n3,1\n4,0").ok, false);
});

console.log(`landmark-hazard-suite: ${passed} passed`);
