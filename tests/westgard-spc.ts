import assert from "node:assert/strict";
import { runWestgardSpc } from "../src/stats/column/westgard-spc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("in-control run passes with zero rules and exact Cp/Cpk = 1.333", () => {
  const res = runWestgardSpc([99, 101, 100, 99.5, 100.5], {
    targetMean: 100,
    targetSd: 2,
    lsl: 92,
    usl: 108,
  });
  assert.ok(!("error" in res));
  assert.equal(res.overallStatus, "PASS");
  assert.equal(res.triggeredRules.length, 0);
  assert.ok(res.cp !== null && Math.abs(res.cp - 4 / 3) < 1e-12);
  assert.ok(res.cpk !== null && Math.abs(res.cpk - 4 / 3) < 1e-12);
});

check("triggers all 6 canonical Westgard rules accurately", () => {
  const warn12s = runWestgardSpc([0, 2.2, 0], { targetMean: 0, targetSd: 1 });
  assert.ok(!("error" in warn12s));
  assert.equal(warn12s.overallStatus, "WARNING");
  assert.deepEqual(warn12s.triggeredRules, ["1_2s"]);

  const rej13s = runWestgardSpc([0, 3.4, 0], { targetMean: 0, targetSd: 1 });
  assert.ok(!("error" in rej13s) && rej13s.triggeredRules.includes("1_3s") && rej13s.overallStatus === "REJECT");

  const rej22s = runWestgardSpc([0, 2.2, 2.3], { targetMean: 0, targetSd: 1 });
  assert.ok(!("error" in rej22s) && rej22s.triggeredRules.includes("2_2s"));

  const rejR4s = runWestgardSpc([2.2, -2.2], { targetMean: 0, targetSd: 1 });
  assert.ok(!("error" in rejR4s) && rejR4s.triggeredRules.includes("R_4s"));

  const rej41s = runWestgardSpc([1.2, 1.3, 1.1, 1.4], { targetMean: 0, targetSd: 1 });
  assert.ok(!("error" in rej41s) && rej41s.triggeredRules.includes("4_1s"));

  const rej10x = runWestgardSpc([0.1, 0.2, 0.3, 0.4, 0.5, 0.2, 0.3, 0.1, 0.4, 0.5], {
    targetMean: 0,
    targetSd: 1,
  });
  assert.ok(!("error" in rej10x) && rej10x.triggeredRules.includes("10_x"));
});

check("refuses invalid limits and fewer than 2 runs loudly", () => {
  assert.ok("error" in runWestgardSpc([100]));
  assert.ok("error" in runWestgardSpc([1, 2, 3], { lsl: 10, usl: 5 }));
  assert.ok("error" in runWestgardSpc([5, 5, 5]));
});

console.log(`westgard-spc: ${passed} passed`);
