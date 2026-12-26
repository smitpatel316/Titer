import assert from "node:assert/strict";
import { computePowerSuite } from "../src/stats/column/power-suite";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("one-way ANOVA power matches classic Cohen (1988) benchmark (k=3, f=0.25 -> n≈53)", () => {
  const res = computePowerSuite({
    kind: "one-way-anova",
    groupsK: 3,
    cohensF: 0.25,
    alpha: 0.05,
    targetPower: 0.8,
  });
  assert.ok(!("error" in res));
  assert.ok(res.requiredN !== null && res.requiredN >= 51 && res.requiredN <= 54, `got ${res.requiredN}`);
  assert.ok(res.achievedPower >= 0.8);
  assert.equal(res.totalN, res.requiredN * 3);
});

check("two-proportion, paired t, and correlation power return consistent required N", () => {
  const prop = computePowerSuite({
    kind: "two-proportion",
    p1: 0.6,
    p2: 0.3,
    alpha: 0.05,
    targetPower: 0.8,
  });
  assert.ok(!("error" in prop));
  assert.ok(prop.requiredN !== null && prop.requiredN >= 40 && prop.requiredN <= 45, `prop n=${prop.requiredN}`);

  const pt = computePowerSuite({
    kind: "paired-t",
    cohensDz: 0.5,
    alpha: 0.05,
    targetPower: 0.8,
  });
  assert.ok(!("error" in pt));
  assert.ok(pt.requiredN !== null && pt.requiredN >= 32 && pt.requiredN <= 36, `paired n=${pt.requiredN}`);

  const corr = computePowerSuite({
    kind: "correlation",
    r: 0.4,
    alpha: 0.05,
    targetPower: 0.8,
  });
  assert.ok(!("error" in corr));
  assert.ok(corr.requiredN !== null && corr.requiredN >= 44 && corr.requiredN <= 49, `corr n=${corr.requiredN}`);
});

check("refuses invalid parameters loudly", () => {
  assert.ok("error" in computePowerSuite({ kind: "one-way-anova", groupsK: 1, cohensF: 0.25 }));
  assert.ok("error" in computePowerSuite({ kind: "two-proportion", p1: 0.5, p2: 0.5 }));
  assert.ok("error" in computePowerSuite({ kind: "correlation", r: 1.0 }));
  assert.ok("error" in computePowerSuite({ kind: "paired-t", cohensDz: 0 }));
});

check("sweep176 A7: fractional groupsK and targetPower <= alpha refused", () => {
  assert.ok("error" in computePowerSuite({ kind: "one-way-anova", groupsK: 2.5, cohensF: 0.25 }));
  assert.ok("error" in computePowerSuite({ kind: "one-way-anova", groupsK: 0, cohensF: 0.25 }));
  assert.ok(
    "error" in
      computePowerSuite({ kind: "paired-t", cohensDz: 0.5, alpha: 0.2, targetPower: 0.1 }),
  );
});

console.log(`\n${passed}/${passed} checks passed.`);
