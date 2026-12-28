import assert from "node:assert/strict";
import { computeMantelCoxTrend, parseTrendSurvivalText } from "../src/stats/survival/mantel-cox-trend";

const rows = [
  { time: 20, event: 1 as const, score: 0 }, { time: 24, event: 1 as const, score: 0 },
  { time: 28, event: 0 as const, score: 0 }, { time: 32, event: 0 as const, score: 0 },
  { time: 10, event: 1 as const, score: 1 }, { time: 14, event: 1 as const, score: 1 },
  { time: 18, event: 1 as const, score: 1 }, { time: 22, event: 0 as const, score: 1 },
  { time: 3, event: 1 as const, score: 2 }, { time: 5, event: 1 as const, score: 2 },
  { time: 7, event: 1 as const, score: 2 }, { time: 9, event: 1 as const, score: 2 },
];

// 1. Strong monotone trend + exact affine score invariance
const res = computeMantelCoxTrend(rows);
assert.equal(res.ok, true);
assert.ok(res.chiSqTrend > 10);
assert.ok(res.pTrend < 0.002);

const affine = computeMantelCoxTrend(rows.map((r) => ({ ...r, score: 10 + 100 * r.score })));
assert.equal(affine.ok, true);
assert.ok(Math.abs(affine.chiSqTrend - res.chiSqTrend) < 1e-10);
assert.ok(Math.abs(affine.pTrend - res.pTrend) < 1e-10);

// 2. Guards & parser
assert.equal(computeMantelCoxTrend(rows.slice(0, 6)).ok, false);
assert.equal(computeMantelCoxTrend(rows.map((r) => ({ ...r, score: r.score === 2 ? 1 : r.score }))).ok, false);
assert.equal(parseTrendSurvivalText("time, event, score\n10,1,0\n12,1,1").ok, true);
assert.equal(parseTrendSurvivalText("NaN, 1, 0").ok, false);

console.log("mantel-cox-trend: 3/3 checks passed");
