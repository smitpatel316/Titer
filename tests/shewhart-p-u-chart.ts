/// <reference types="node" />
import assert from "node:assert/strict";
import {
  computeAttributeChart,
  parseAttributeSubgroupsText,
} from "../src/stats/column/shewhart-p-u-chart";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("p-chart variable limits, Laney sigma_z, and OOC detection", () => {
  const parsed = parseAttributeSubgroupsText(
    "Subgroup,count,n\nS1,4,100\nS2,6,120\nS3,5,100\nS4,18,100\nS5,4,110\nS6,5,100",
  );
  assert.ok(parsed.ok);
  const res = computeAttributeChart({ rows: parsed.rows, chartType: "p" });
  assert.ok(res.ok);
  assert.equal(res.chartType, "p");
  assert.ok(Math.abs(res.center - 42 / 630) < 1e-6);
  assert.ok(res.sigmaZ > 1.5);
  assert.equal(res.oocCount, 1);
  assert.equal(res.points[3].ooc, true);
  assert.equal(res.points[0].lcl, 0);
  assert.ok(res.points[1].ucl < res.points[0].ucl); // larger n -> tighter limit
});

check("u-chart rate calculation with fractional exposure and rejection of bad chartType", () => {
  const res = computeAttributeChart({
    chartType: "u",
    rows: [
      { label: "A", count: 3, sampleSize: 1.5 },
      { label: "B", count: 6, sampleSize: 3.0 },
      { label: "C", count: 2, sampleSize: 1.0 },
    ],
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.center - 2.0) < 1e-9);
  assert.equal(res.oocCount, 0);

  const badType = computeAttributeChart({
    chartType: "np" as "p",
    rows: [
      { count: 1, sampleSize: 10 },
      { count: 2, sampleSize: 10 },
    ],
  });
  assert.ok(!badType.ok && badType.error.includes("chartType"));
});

check("parser preserves corrupt numeric row 0 and rejects count > n for p-chart", () => {
  const corrupt = parseAttributeSubgroupsText("abc,10\n2,10\n3,10");
  assert.ok(!corrupt.ok || corrupt.rows.length >= 2);
  const numericCorrupt = parseAttributeSubgroupsText("NaN,10\n2,10\n3,10");
  assert.ok(!numericCorrupt.ok);

  const tooBig = computeAttributeChart({
    chartType: "p",
    rows: [
      { count: 12, sampleSize: 10 },
      { count: 1, sampleSize: 10 },
    ],
  });
  assert.ok(!tooBig.ok && tooBig.error.includes("exceed"));
});

console.log(`\n${passed}/${passed} checks passed.`);
