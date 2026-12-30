import assert from "node:assert/strict";
import { computeWestgardMultiRuleQc, parseWestgardZScoresText } from "../src/stats/column/westgard-multi-rule-qc";

const p = parseWestgardZScoresText("0.2 -0.5 1.1 2.3 2.5 -0.1");
assert.ok(p.ok);
const r = computeWestgardMultiRuleQc(p);
assert.ok(r.ok && r.warn12s && r.rule22s && !r.rule13s && !r.ruleR4s && r.rejected);
const okRun = computeWestgardMultiRuleQc({ zScores: [0.1, -0.3, 0.5, -0.2] });
assert.ok(okRun.ok && !okRun.rejected && okRun.triggeredRules.length === 0);
const r4s = computeWestgardMultiRuleQc({ zScores: [2.2, -2.1] });
assert.ok(r4s.ok && r4s.ruleR4s && r4s.rejected);
const shift = computeWestgardMultiRuleQc({ zScores: [0.1, 0.2, 0.3, 0.1, 0.4, 0.2, 0.5, 0.3, 0.1, 0.2] });
assert.ok(shift.ok && shift.rule10x && shift.rejected);
assert.ok(!parseWestgardZScoresText("0.1").ok);
console.log("1/1 westgard-multi-rule-qc tests passed.");
