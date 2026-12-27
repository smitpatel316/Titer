import assert from "node:assert/strict";
import {
  computeGroupSequential,
  parseFractions,
} from "../src/stats/column/group-sequential";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("2-look OBF [0.5, 1.0] alpha=0.05 yields expected boundaries and alpha sum", () => {
  const res = computeGroupSequential({ fractions: [0.5, 1.0], alpha: 0.05, spending: "obf" });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.stages[0].zCrit - 2.7718) < 0.005);
  assert.ok(Math.abs(res.stages[1].zCrit - 1.98) < 0.01);
  assert.ok(res.stages[0].zCrit > res.stages[1].zCrit);
  const sumAlpha = res.stages.reduce((acc, s) => acc + s.incrementalAlpha, 0);
  assert.ok(Math.abs(sumAlpha - 0.05) < 1e-12);
});

check("Pocock spends more early than OBF; Haybittle-Peto fixes interim Z=3.000", () => {
  const obf = computeGroupSequential({ fractions: [0.25, 0.5, 0.75, 1.0], spending: "obf" });
  const poc = computeGroupSequential({ fractions: [0.25, 0.5, 0.75, 1.0], spending: "pocock" });
  const hp = computeGroupSequential({ fractions: [0.25, 0.5, 0.75, 1.0], spending: "haybittle-peto" });
  assert.ok(obf.ok && poc.ok && hp.ok);
  assert.ok(poc.stages[0].zCrit < obf.stages[0].zCrit);
  assert.ok(poc.stages[3].zCrit > obf.stages[3].zCrit);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(hp.stages[i].zCrit - 3.0) < 1e-3);
  }
});

check("conditional power distinguishes strong signal vs futility; bad inputs rejected", () => {
  const strong = computeGroupSequential({
    fractions: [0.5, 1.0],
    interim: { fraction: 0.5, observedZ: 2.0 },
  });
  assert.ok(strong.ok && strong.conditionalPower);
  assert.ok(strong.conditionalPower.conditionalPower > 0.75);
  assert.equal(strong.conditionalPower.verdict, "Continue");

  const futile = computeGroupSequential({
    fractions: [0.5, 1.0],
    interim: { fraction: 0.5, observedZ: 0.0, driftTheta: 0.0 },
  });
  assert.ok(futile.ok && futile.conditionalPower);
  assert.ok(futile.conditionalPower.conditionalPower < 0.01);
  assert.equal(futile.conditionalPower.verdict, "Strong futility");

  assert.equal(parseFractions("").ok, false);
  assert.equal(parseFractions("0.5").ok, false);
  assert.equal(computeGroupSequential({ fractions: [0.5, 0.4, 1.0] }).ok, false);
  assert.equal(computeGroupSequential({ fractions: [0.5, 0.8] }).ok, false);
  assert.equal(computeGroupSequential({ fractions: [0.5, 1.0], alpha: 1 }).ok, false);
});

console.log(`group-sequential: ${passed} passed`);
