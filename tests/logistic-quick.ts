import assert from "node:assert/strict";
import { fitLogisticQuick } from "../src/stats/xy/logistic-quick";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("symmetric grouped dose-response yields exact LD50 = 2.0 and Fieller CI", () => {
  const res = fitLogisticQuick([
    { x: 0, events: 1, trials: 20 },
    { x: 1, events: 3, trials: 20 },
    { x: 2, events: 10, trials: 20 },
    { x: 3, events: 17, trials: 20 },
    { x: 4, events: 19, trials: 20 },
  ]);
  assert.ok(!("error" in res));
  assert.equal(res.converged, true);
  assert.equal(res.totalTrials, 100);
  assert.equal(res.totalEvents, 50);
  assert.ok(res.ld50 !== null && Math.abs(res.ld50 - 2.0) < 1e-6);
  assert.ok(res.slope > 1.0);
  assert.ok(res.oddsRatio > 2.5);
  assert.equal(res.ld50CiMethod, "fieller");
  assert.ok(res.ld50CiLow !== null && res.ld50CiHigh !== null);
  assert.ok(res.ld50CiLow < 2.0 && res.ld50CiHigh > 2.0);
  assert.ok(res.mcFaddenR2 > 0.3);
  assert.ok(res.lrPValue < 1e-6);
  assert.equal(res.table.columns.length, 7);
});

check("ungrouped binary 0/1 rows fit cleanly", () => {
  const rows = [
    { x: 0, events: 0 },
    { x: 1, events: 0 },
    { x: 1, events: 1 },
    { x: 2, events: 0 },
    { x: 2, events: 1 },
    { x: 2, events: 1 },
    { x: 3, events: 1 },
    { x: 4, events: 1 },
  ];
  const res = fitLogisticQuick(rows, { xLabel: "Conc" });
  assert.ok(!("error" in res));
  assert.equal(res.totalTrials, 8);
  assert.equal(res.totalEvents, 5);
  assert.ok(res.slope > 0);
  assert.ok(res.ld50 !== null && res.ld50 > 0 && res.ld50 < 4);
});

check("refuses complete separation and degenerate outcomes loudly", () => {
  const separated = fitLogisticQuick([
    { x: 0, events: 0, trials: 10 },
    { x: 1, events: 0, trials: 10 },
    { x: 2, events: 10, trials: 10 },
    { x: 3, events: 10, trials: 10 },
  ]);
  assert.ok("error" in separated);

  const allZero = fitLogisticQuick([
    { x: 0, events: 0, trials: 5 },
    { x: 1, events: 0, trials: 5 },
  ]);
  assert.ok("error" in allZero);
});

console.log(`logistic-quick: ${passed} passed`);
