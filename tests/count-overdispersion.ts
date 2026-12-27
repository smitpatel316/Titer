import assert from "node:assert/strict";
import {
  computeCountOverdispersion,
  parseCountVector,
} from "../src/stats/column/count-overdispersion";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("equidispersed Poisson-like counts yield Fano < 1.2 and recommend Poisson", () => {
  const res = computeCountOverdispersion([1, 2, 2, 3, 3, 3, 4, 4, 5, 3, 2, 4, 3, 2, 4]);
  assert.ok(res.ok);
  assert.ok(res.fanoFactor < 1.2);
  assert.equal(res.recommendedModel, "Poisson");
});

check("strongly overdispersed counts trigger LRT and recommend Negative Binomial", () => {
  const res = computeCountOverdispersion([0, 0, 1, 1, 2, 3, 5, 8, 12, 18, 25, 40]);
  assert.ok(res.ok);
  assert.ok(res.pOverdispersion < 1e-6);
  assert.ok(res.pLrtNb < 1e-4);
  assert.ok(res.nbSizeR !== null && res.nbSizeR > 0);
  assert.equal(res.recommendedModel, "Negative Binomial");
});

check("zero-inflated counts recover zipPi ~0.40 and recommend ZIP", () => {
  const res = computeCountOverdispersion([
    0, 0, 0, 0, 0, 0, 0, 0, 4, 5, 6, 4, 7, 5, 6, 8, 5, 4, 6, 7,
  ]);
  assert.ok(res.ok);
  assert.ok(res.zipPi > 0.3 && res.zipPi < 0.5);
  assert.equal(res.recommendedModel, "Zero-Inflated Poisson");
  assert.equal(res.tableData.columns.join(","), "Model,LogLik,AIC,BIC,Key Parameters");
});

check("parser and solver reject negative, decimal, all-zero, empty, and n<5 inputs", () => {
  assert.equal(parseCountVector("").ok, false);
  assert.equal(parseCountVector("1, 2, 3, 4").ok, false);
  assert.equal(parseCountVector("1, 2, -1, 3, 4").ok, false);
  assert.equal(parseCountVector("1, 2.5, 3, 4, 5").ok, false);
  assert.equal(computeCountOverdispersion([0, 0, 0, 0, 0]).ok, false);
});

console.log(`count-overdispersion: ${passed} passed`);
