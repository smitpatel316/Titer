import assert from "node:assert/strict";
import {
  computeDistributionDistance,
  parseSampleList,
} from "../src/stats/column/distribution-distance";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("identical samples yield W1=0, CvM=0, A2=0, and p>0.5", () => {
  const s = [1, 2, 3, 4, 5, 6];
  const res = computeDistributionDistance(s, s);
  assert.ok(res.ok);
  assert.ok(Math.abs(res.wasserstein1) < 1e-12);
  assert.ok(Math.abs(res.cramerVonMisesT) < 1e-12);
  assert.ok(Math.abs(res.andersonDarlingA2) < 1e-12);
  assert.ok(res.andersonDarlingP > 0.5);
});

check("constant shift B=A+5 yields exact W1=5.0; separated samples trigger pAd<0.01", () => {
  const a = [1, 2, 3, 4, 5, 6];
  const b = a.map((x) => x + 5);
  const shift = computeDistributionDistance(a, b);
  assert.ok(shift.ok);
  assert.ok(Math.abs(shift.wasserstein1 - 5.0) < 1e-12);

  const sep = computeDistributionDistance([1, 2, 3, 4, 5, 6], [11, 12, 13, 14, 15, 16]);
  assert.ok(sep.ok);
  assert.ok(sep.andersonDarlingP < 0.01);
  assert.ok(sep.cramerVonMisesT > 0.5);
});

check("handles heavy ties cleanly and rejects invalid inputs", () => {
  const tied = computeDistributionDistance([1, 1, 2, 2, 3, 3], [1, 2, 2, 3, 3, 4]);
  assert.ok(tied.ok);
  assert.ok(Number.isFinite(tied.andersonDarlingA2) && tied.andersonDarlingA2 >= 0);

  assert.equal(parseSampleList("").ok, false);
  assert.equal(parseSampleList("1, 2").ok, false);
  assert.equal(computeDistributionDistance([5, 5, 5], [5, 5, 5]).ok, false);
});

console.log(`distribution-distance: ${passed} passed`);
