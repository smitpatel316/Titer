import assert from "node:assert/strict";
import {
  analyzeBrunnerMunzel,
  parseStrictNumberList,
} from "../src/stats/column/brunner-munzel-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("exact pHat, A12, and Cliff's delta match pairwise dominance with ties", () => {
  const x = [1, 2, 2, 3];
  const y = [2, 3, 4, 5];
  const res = analyzeBrunnerMunzel({ groupX: x, groupY: y });
  assert.ok(res.ok);
  let wins = 0;
  for (const xi of x) {
    for (const yj of y) {
      if (xi < yj) wins += 1;
      else if (xi === yj) wins += 0.5;
    }
  }
  const exactP = wins / (x.length * y.length);
  assert.ok(Math.abs(res.pHat - exactP) < 1e-12);
  assert.ok(Math.abs(res.cliffsDelta - (1 - 2 * exactP)) < 1e-12);
  assert.ok(Math.abs(res.varghaDelaneyA12 - (1 - exactP)) < 1e-12);
});

check("heteroscedastic separation triggers p<0.01; identical groups yield pHat=0.5, p=1", () => {
  const sep = analyzeBrunnerMunzel({
    groupX: [1, 2, 1, 2, 3, 2, 1],
    groupY: [3, 5, 4, 6, 4, 7, 5],
  });
  assert.ok(sep.ok);
  assert.ok(sep.pValue < 0.01);
  assert.equal(sep.significant, true);

  const same = analyzeBrunnerMunzel({ groupX: [1, 2, 3, 4], groupY: [1, 2, 3, 4] });
  assert.ok(same.ok);
  assert.ok(Math.abs(same.pHat - 0.5) < 1e-12);
  assert.ok(Math.abs(same.wStat) < 1e-12);
  assert.ok(Math.abs(same.pValue - 1) < 1e-12);
});

check("handles complete separation and rejects invalid inputs", () => {
  const comp = analyzeBrunnerMunzel({ groupX: [1, 2, 3], groupY: [10, 11, 12] });
  assert.ok(comp.ok);
  assert.equal(comp.completeSeparation, true);
  assert.equal(comp.pHat, 1);
  assert.equal(comp.pValue, 0.1); // exact permutation floor 2/C(6,3), sweep181

  assert.equal(analyzeBrunnerMunzel({ groupX: [1, 2], groupY: [3, 4, 5] }).ok, false);
  assert.equal(parseStrictNumberList("").ok, false);
  assert.equal(parseStrictNumberList("1, x, 3").ok, false);
});

console.log(`brunner-munzel-suite: ${passed} passed`);
