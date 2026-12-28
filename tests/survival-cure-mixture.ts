/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMixtureCureModel, parseCureSurvivalText } from "../src/stats/survival/survival-cure-mixture";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Weibull & exponential mixture cure model recovers positive cure fraction and plateau check", () => {
  const p = parseCureSurvivalText("time,event\n2,1\n4,1\n6,1\n8,1\n12,0\n18,0\n24,0\n30,0");
  assert.ok(p.ok);
  const w = computeMixtureCureModel({ obs: p.obs, distribution: "weibull", landmarkTime: 20 });
  const e = computeMixtureCureModel({ obs: p.obs, distribution: "exponential", landmarkTime: 20 });
  assert.ok(w.ok && e.ok);
  assert.ok(w.cureFraction > 0.25 && w.cureFraction < 0.75, `pi=${w.cureFraction}`);
  assert.equal(w.mallerZhouPlateau, true);
  assert.ok(w.popSurvivalAtLandmark >= w.cureFraction);
  assert.equal(e.shapeK, 1);
});

check("Rejects unknown distribution and invalid event values", () => {
  const bad = computeMixtureCureModel({ obs: [{ time: 1, event: 1 }, { time: 2, event: 1 }, { time: 3, event: 1 }, { time: 4, event: 0 }, { time: 5, event: 0 }, { time: 6, event: 0 }], distribution: "gamma" });
  assert.ok(!bad.ok && bad.error.includes("distribution must be one of"));
  assert.equal(parseCureSurvivalText("1,2\n2,1\n3,1\n4,0\n5,0\n6,0").ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
