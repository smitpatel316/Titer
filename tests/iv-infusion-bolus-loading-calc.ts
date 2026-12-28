/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBolusPlusInfusion, computeInfusionProfile, computePostInfusionDecay } from "../src/lib/iv-infusion-bolus-loading-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("IV infusion steady state, exact bolus+maint invariance, and post-infusion AUC", () => {
  const inf = computeInfusionProfile({ rateMgPerH: 100, clLPerH: 5, vdL: 50, timeH: 0 });
  assert.ok(inf.ok && Math.abs(inf.cSsMgL - 20) < 1e-12 && inf.cAtTMgL === 0);

  const bol = computeBolusPlusInfusion({ targetCssMgL: 20, clLPerH: 5, vdL: 50, evalTimeH: 7.5 });
  assert.ok(bol.ok);
  assert.equal(bol.loadingBolusMg, 1000);
  assert.equal(bol.maintRateMgPerH, 100);
  assert.ok(Math.abs(bol.cAtEvalMgL - 20) < 1e-12 && Math.abs(bol.deviationPct) < 1e-12);

  const post = computePostInfusionDecay({ rateMgPerH: 100, tInfH: 10, clLPerH: 5, vdL: 50, postStopH: 0 });
  assert.ok(post.ok && Math.abs(post.auc0InfMgHPerL - 200) < 1e-12 && Math.abs(post.cPostMgL - post.cEndInfMgL) < 1e-12);
});

console.log(`\n${passed}/${passed} checks passed.`);
