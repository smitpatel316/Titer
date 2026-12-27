import assert from "node:assert/strict";
import {
  fitWeibullReliability,
  parseSurvivalRows,
  weibullProfileScore,
  type SurvivalRow,
} from "../src/stats/survival/weibull-aft-reliability";

// Check 1: Uncensored wear-out synthetic data recovers k > 1.8, LRT rejects k=1, B10 < median < B90
const wearOut: SurvivalRow[] = [
  15, 21, 25, 28, 31, 34, 36, 39, 42, 45, 49, 53,
].map((t) => ({ time: t, event: 1 as const }));
const r1 = fitWeibullReliability(wearOut);
assert.equal(r1.ok, true);
assert.ok(r1.shapeK > 1.8, `expected k > 1.8, got ${r1.shapeK}`);
assert.ok(r1.pLrtExp < 0.05, `expected LRT p < 0.05, got ${r1.pLrtExp}`);
assert.ok(r1.b10Life < r1.medianLife && r1.medianLife < r1.b90Life);
assert.equal(r1.hazardRegime, "Wear-Out (Increasing)");

// Check 2: Right-censored data shifts scale upward vs treating censored as events, score ≈ 0
const censoredRows: SurvivalRow[] = [
  { time: 18.5, event: 1 },
  { time: 24.1, event: 1 },
  { time: 27.3, event: 1 },
  { time: 30.8, event: 1 },
  { time: 33.2, event: 0 },
  { time: 35.6, event: 1 },
  { time: 38.9, event: 1 },
  { time: 41.4, event: 1 },
  { time: 44.0, event: 0 },
  { time: 47.2, event: 1 },
  { time: 50.5, event: 1 },
  { time: 54.8, event: 1 },
];
const rc = fitWeibullReliability(censoredRows);
const uncensoredSame = fitWeibullReliability(censoredRows.map((r) => ({ time: r.time, event: 1 })));
assert.equal(rc.ok, true);
assert.equal(uncensoredSame.ok, true);
assert.ok(
  rc.scaleLambda > uncensoredSame.scaleLambda,
  `expected censored scale ${rc.scaleLambda} > uncensored ${uncensoredSame.scaleLambda}`,
);
assert.ok(
  Math.abs(weibullProfileScore(censoredRows, rc.shapeK)) < 1e-6,
  `expected |score| < 1e-6, got ${rc.scoreResidual}`,
);

// Check 3: Rejects non-positive times, < 3 events, invalid event flags, bad text
assert.equal(parseSurvivalRows("0, 1\n2, 1\n3, 1\n4, 1\n5, 1").ok, false);
assert.equal(parseSurvivalRows("1, 2\n2, 1\n3, 1\n4, 1\n5, 1").ok, false);
assert.equal(parseSurvivalRows("bad line").ok, false);
assert.equal(
  fitWeibullReliability([
    { time: 10, event: 1 },
    { time: 20, event: 1 },
    { time: 30, event: 0 },
    { time: 40, event: 0 },
    { time: 50, event: 0 },
  ]).ok,
  false,
);

console.log("weibull-aft-reliability: 3/3 checks passed");
