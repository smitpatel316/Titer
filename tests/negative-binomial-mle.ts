import assert from "node:assert/strict";
import { fitNegativeBinomialMle, parseCountSeries } from "../src/stats/column/negative-binomial-mle";

// Check 1: Strongly overdispersed counts
const over = [0, 0, 1, 2, 1, 0, 3, 18, 25, 4, 0, 2, 12, 31, 1, 0, 7, 15, 2, 0];
const rOver = fitNegativeBinomialMle(over);
assert.equal(rOver.ok, true);
assert.ok(rOver.varToMeanRatio > 3);
assert.ok(rOver.lrtStat > 10);
assert.ok(rOver.pValue < 0.005);

// Check 2: Equidispersed Poisson-like counts
const pois = [1, 2, 2, 3, 3, 3, 4, 4, 2, 3, 1, 4, 3, 2, 3, 5, 2, 3, 4, 2];
const rPois = fitNegativeBinomialMle(pois);
assert.equal(rPois.ok, true);
assert.ok(rPois.pValue > 0.2, `p=${rPois.pValue}`);

// Check 3: Validation guards
assert.equal(parseCountSeries("0, -1, 2").ok, false);
assert.equal(parseCountSeries("1.5, 2, 3").ok, false);
assert.equal(fitNegativeBinomialMle([1, 2, 3]).ok, false);
assert.equal(fitNegativeBinomialMle(new Array(12).fill(0)).ok, false);

console.log("negative-binomial-mle: 3/3 checks passed");
