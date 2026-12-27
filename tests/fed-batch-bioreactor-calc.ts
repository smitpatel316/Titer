import assert from "node:assert/strict";
import {
  computeExponentialFeed,
  computeIvcdQp,
  computeOsmolalityBalance,
} from "../src/lib/fed-batch-bioreactor-calc";

// Check 1: Exponential feed rate & integral exact
const feed = computeExponentialFeed({
  x0GL: 2,
  v0L: 10,
  muPerHr: 0.05,
  yieldGPerG: 0.5,
  feedConcGL: 200,
  durationHr: 20,
});
assert.equal(feed.ok, true);
assert.ok(Math.abs(feed.f0LPerHr - 0.01) < 1e-9);
assert.ok(Math.abs(feed.fEndLPerHr - 0.01 * Math.E) < 1e-9);
assert.ok(Math.abs(feed.cumulativeFeedL - 0.2 * (Math.E - 1)) < 1e-9);

// Check 2: IVCD & qP unit-exact (1000 mg/L / 50 = 20 pg/cell/day)
const qp = computeIvcdQp(
  [
    { day: 0, vcdMCellsMl: 10 },
    { day: 5, vcdMCellsMl: 10 },
  ],
  1000,
);
assert.equal(qp.ok, true);
assert.ok(Math.abs(qp.ivcd - 50) < 1e-9);
assert.ok(Math.abs(qp.qpPgCellDay - 20) < 1e-9);

// Check 3: Osmolality balance & >400 warning + guards
const osm = computeOsmolalityBalance({
  cultureVolL: 10,
  cultureOsm: 300,
  feedVolL: 2,
  feedOsm: 1000,
});
assert.equal(osm.ok, true);
assert.ok(Math.abs(osm.finalOsm - 5000 / 12) < 1e-9);
assert.equal(osm.hyperOsmWarning, true);

assert.equal(
  computeExponentialFeed({
    x0GL: 0,
    v0L: 10,
    muPerHr: 0.05,
    yieldGPerG: 0.5,
    feedConcGL: 200,
    durationHr: 20,
  }).ok,
  false,
);
assert.equal(computeIvcdQp([{ day: 0, vcdMCellsMl: 1 }], 100).ok, false);

console.log("fed-batch-bioreactor-calc: 3/3 checks passed");
