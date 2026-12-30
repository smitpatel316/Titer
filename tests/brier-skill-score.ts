import assert from "node:assert/strict";
import { computeBrierSkillScore, parseBrierPairsText } from "../src/stats/column/brier-skill-score";

const p = parseBrierPairsText("0.9 1\n0.8 1\n0.7 1\n0.2 0\n0.1 0\n0.3 0");
assert.ok(p.ok);
const r = computeBrierSkillScore(p);
assert.ok(
  r.ok &&
    r.n === 6 &&
    Math.abs(r.baseRate - 0.5) < 1e-9 &&
    Math.abs(r.brierScore - 0.28 / 6) < 1e-9 &&
    Math.abs(r.refBrierScore - 0.25) < 1e-9 &&
    Math.abs(r.brierSkillScore - (1 - 0.28 / 1.5)) < 1e-9,
);
assert.ok(!parseBrierPairsText("0.9 1\n0.8 1").ok);
assert.ok(!parseBrierPairsText("1.2 1\n0.8 1\n0.7 1\n0.2 0\n0.1 0").ok);
assert.ok(!computeBrierSkillScore({ probs: [0.5, 0.5, 0.5, 0.5, 0.5], outcomes: [1, 1, 1, 1, 1] }).ok);
console.log("1/1 brier-skill-score tests passed.");
