import assert from "node:assert/strict";
import { detectChangepoints, parseChangepointSeries } from "../src/stats/xy/poisson-changepoint-pelt";

// 1. Poisson regime shifts detected cleanly
const pSeries = [3, 2, 4, 3, 2, 3, 14, 16, 15, 13, 17, 15, 4, 3, 2, 5, 3, 4];
const pRes = detectChangepoints({ values: pSeries, model: "poisson", minSegLen: 3 });
assert.equal(pRes.ok, true);
assert.deepEqual(pRes.changepoints, [7, 13]);
assert.ok(pRes.deltaBic > 30);
assert.ok(pRes.topSplitPValue < 1e-4);

// 2. Normal regime shift
const nSeries = [1.0, 1.1, 0.9, 1.0, 1.2, 0.8, 5.0, 5.1, 4.9, 5.2, 4.8, 5.0];
const nRes = detectChangepoints({ values: nSeries, model: "normal", minSegLen: 2 });
assert.equal(nRes.ok, true);
assert.deepEqual(nRes.changepoints, [7]);

// 3. Strict model & data validation
assert.equal(detectChangepoints({ values: pSeries, model: "nope" as "poisson" }).ok, false);
assert.equal(detectChangepoints({ values: [1, 2, -1, 3, 4, 5, 6, 7], model: "poisson" }).ok, false);
assert.equal(detectChangepoints({ values: [1, 2, 3], model: "poisson" }).ok, false);
assert.equal(parseChangepointSeries("1, 2, bad, 4").ok, false);

console.log("poisson-changepoint-pelt: 3/3 checks passed");
