import assert from "node:assert/strict";
import {
  computePoissonExactCi,
  computeProportionCis,
  parseStrictFinite,
} from "../src/stats/contingency/exact-ci-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Clopper-Pearson boundary symmetry at k=0 and k=10 (n=10)", () => {
  const zero = computeProportionCis({ successes: 0, trials: 10, alpha: 0.05 });
  const full = computeProportionCis({ successes: 10, trials: 10, alpha: 0.05 });
  assert.ok(zero.ok && full.ok);
  const expected = 1 - Math.pow(0.025, 0.1);
  assert.equal(zero.clopperPearson.low, 0);
  assert.ok(Math.abs(zero.clopperPearson.high - expected) < 1e-6);
  assert.ok(zero.ruleOfThreeUpper !== null && Math.abs(zero.ruleOfThreeUpper - -Math.log(0.05) / 10) < 1e-12);
  assert.equal(full.clopperPearson.high, 1);
  assert.ok(Math.abs(full.clopperPearson.low - (1 - expected)) < 1e-6);
});

check("interior k=15, n=50 obeys CP width >= Wilson width and Jeffreys in [0,1]", () => {
  const res = computeProportionCis({ successes: 15, trials: 50, alpha: 0.05 });
  assert.ok(res.ok);
  const cpWidth = res.clopperPearson.high - res.clopperPearson.low;
  const wWidth = res.wilson.high - res.wilson.low;
  assert.ok(cpWidth >= wWidth);
  assert.ok(res.jeffreys.low > 0 && res.jeffreys.low < res.pHat);
  assert.ok(res.jeffreys.high > res.pHat && res.jeffreys.high < 1);
});

check("Garwood Poisson exact CI matches -ln(0.025) at k=0 and rejects invalid inputs", () => {
  const pois = computePoissonExactCi({ events: 0, exposure: 1, multiplier: 1, alpha: 0.05 });
  assert.ok(pois.ok);
  assert.equal(pois.garwoodCount.low, 0);
  assert.ok(Math.abs(pois.garwoodCount.high - -Math.log(0.025)) < 1e-5);

  const pos = computePoissonExactCi({ events: 12, exposure: 100, multiplier: 1000, alpha: 0.05 });
  assert.ok(pos.ok && pos.byarRate !== null);
  assert.ok(Math.abs(pos.garwoodRate.low - pos.byarRate.low) < 2);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeProportionCis({ successes: 11, trials: 10 }).ok, false);
  assert.equal(computeProportionCis({ successes: 1.5, trials: 10 }).ok, false);
  assert.equal(computePoissonExactCi({ events: 2, exposure: 0 }).ok, false);
});

console.log(`exact-ci-suite: ${passed} passed`);
