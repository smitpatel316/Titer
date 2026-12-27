import assert from "node:assert/strict";
import {
  fitMetaRegression,
  parseMetaRegStudies,
} from "../src/stats/column/meta-regression-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("strong dose moderator explains heterogeneity with R2 > 0.7 and p < 0.01", () => {
  const studies = [
    { yi: 0.15, sei: 0.12, xi: 1 },
    { yi: 0.32, sei: 0.1, xi: 2 },
    { yi: 0.48, sei: 0.11, xi: 3 },
    { yi: 0.72, sei: 0.12, xi: 4 },
    { yi: 0.88, sei: 0.1, xi: 5 },
    { yi: 1.12, sei: 0.13, xi: 6 },
    { yi: 1.3, sei: 0.11, xi: 7 },
    { yi: 1.54, sei: 0.12, xi: 8 },
  ];
  const res = fitMetaRegression({ studies });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.slope - 0.2) < 0.02);
  assert.ok(res.r2Analog > 0.7);
  assert.ok(res.pSlope < 0.01);
  assert.ok(res.pSlopeKh < 0.01);
});

check("null moderator yields non-significant slope p > 0.2", () => {
  const studies = [
    { yi: 0.5, sei: 0.2, xi: 1 },
    { yi: 0.3, sei: 0.2, xi: 2 },
    { yi: 0.6, sei: 0.2, xi: 3 },
    { yi: 0.2, sei: 0.2, xi: 4 },
    { yi: 0.55, sei: 0.2, xi: 5 },
    { yi: 0.35, sei: 0.2, xi: 6 },
  ];
  const res = fitMetaRegression({ studies });
  assert.ok(res.ok);
  assert.ok(res.pSlope > 0.2);
  assert.ok(res.pSlopeKh > 0.2);
});

check("rejects constant moderator, non-positive sei, <4 studies, and bad text", () => {
  const badSe = [
    { yi: 0.1, sei: 0, xi: 1 }, { yi: 0.2, sei: 0.1, xi: 2 },
    { yi: 0.3, sei: 0.1, xi: 3 }, { yi: 0.4, sei: 0.1, xi: 4 },
  ];
  assert.equal(fitMetaRegression({ studies: badSe }).ok, false);
  const constX = badSe.map((s) => ({ yi: s.yi, sei: 0.1, xi: 2 }));
  assert.equal(fitMetaRegression({ studies: constX }).ok, false);
  assert.equal(fitMetaRegression({ studies: badSe.slice(1) }).ok, false);
  assert.equal(parseMetaRegStudies("").ok, false);
});

console.log(`meta-regression-suite: ${passed} passed`);
