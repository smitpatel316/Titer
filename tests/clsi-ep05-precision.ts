import assert from "node:assert/strict";
import { computeClsiEp05Precision, parseEp05Text } from "../src/stats/grouped/clsi-ep05-precision";

const rows = [
  { day: "D1", value: 100.2 }, { day: "D1", value: 101.1 }, { day: "D1", value: 99.8 },
  { day: "D2", value: 102.4 }, { day: "D2", value: 103.0 }, { day: "D2", value: 101.9 },
  { day: "D3", value: 98.7 }, { day: "D3", value: 99.5 }, { day: "D3", value: 98.9 },
  { day: "D4", value: 101.5 }, { day: "D4", value: 100.8 }, { day: "D4", value: 101.2 },
  { day: "D5", value: 99.3 }, { day: "D5", value: 100.1 }, { day: "D5", value: 99.6 },
];

// 1. Balanced nested variance components & CIs
const res = computeClsiEp05Precision(rows);
assert.equal(res.ok, true);
assert.equal(res.nDays, 5);
assert.equal(res.totalN, 15);
assert.ok(Math.abs(res.n0 - 3) < 1e-12);
assert.ok(res.sdWithinLab >= res.sdRepeat);
assert.ok(res.ciRepeatLow < res.sdRepeat && res.sdRepeat < res.ciRepeatHigh);
assert.ok(res.ciWithinLabLow < res.sdWithinLab && res.sdWithinLab < res.ciWithinLabHigh);

// 2. Unbalanced effective n0 & guards
const unbal = computeClsiEp05Precision([...rows, { day: "D5", value: 99.9 }]);
assert.equal(unbal.ok, true);
assert.ok(unbal.n0 > 3 && unbal.n0 < 4);
assert.equal(computeClsiEp05Precision(rows.slice(0, 5)).ok, false);
assert.equal(computeClsiEp05Precision(rows.map((r) => ({ ...r, value: 10 }))).ok, false);

// 3. Parser strictness
assert.equal(parseEp05Text("Day, Value\nD1, 10\nD1, 11").ok, true);
assert.equal(parseEp05Text("D1, NaN\nD1, 11").ok, false);

console.log("clsi-ep05-precision: 3/3 checks passed");
