import assert from "node:assert/strict";
import { fitProbitLd50 } from "../src/stats/xy/probit-ld50";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("symmetric log10 doses yield exact LD50 = 100.0 and Fieller CI", () => {
  const res = fitProbitLd50([
    { dose: 10, dead: 1, total: 20 },
    { dose: 31.6227766, dead: 4, total: 20 },
    { dose: 100, dead: 10, total: 20 },
    { dose: 316.227766, dead: 16, total: 20 },
    { dose: 1000, dead: 19, total: 20 },
  ]);
  assert.ok(!("error" in res));
  assert.ok(Math.abs(res.ld50.dose - 100.0) < 0.05);
  assert.ok(res.ld10.dose < res.ld50.dose && res.ld50.dose < res.ld90.dose);
  assert.equal(res.ld50.ciMethod, "fieller");
  assert.ok(res.ld50.ciLow < 100 && res.ld50.ciHigh > 100);
  assert.equal(res.heterogeneityFactor, 1);
});

check("Abbott background mortality shifts LD50 upward cleanly", () => {
  const rows = [
    { dose: 10, dead: 3, total: 20 },
    { dose: 31.6, dead: 6, total: 20 },
    { dose: 100, dead: 12, total: 20 },
    { dose: 316.2, dead: 17, total: 20 },
    { dose: 1000, dead: 19, total: 20 },
  ];
  const raw = fitProbitLd50(rows, { controlMortality: 0 });
  const abbott = fitProbitLd50(rows, { controlMortality: 0.1 });
  assert.ok(!("error" in raw) && !("error" in abbott));
  assert.ok(abbott.ld50.dose > raw.ld50.dose);
});

check("refuses complete separation and non-positive doses loudly", () => {
  assert.ok(
    "error" in
      fitProbitLd50([
        { dose: 1, dead: 0, total: 10 },
        { dose: 10, dead: 0, total: 10 },
        { dose: 100, dead: 10, total: 10 },
        { dose: 1000, dead: 10, total: 10 },
      ]),
  );
  assert.ok(
    "error" in
      fitProbitLd50([
        { dose: 0, dead: 1, total: 10 },
        { dose: 10, dead: 5, total: 10 },
        { dose: 100, dead: 9, total: 10 },
      ]),
  );
});

console.log(`probit-ld50: ${passed} passed`);
