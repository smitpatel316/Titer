import assert from "node:assert/strict";
import { computeSubkoviakSingleAdmin, parseSubkoviakScoresText } from "../src/stats/column/subkoviak-single-admin";

const res = computeSubkoviakSingleAdmin({
  scores: [14, 18, 22, 25, 27, 19, 16, 24, 21, 26],
  itemCount: 30,
  cutScore: 21,
  reliability: 0.82,
});
assert.equal(res.ok, true);
if (res.ok) {
  assert.ok(res.p0 >= res.pc && res.p0 <= 1);
  assert.ok(res.kappaS >= 0 && res.kappaS <= 1);
  assert.equal(res.tableData.columns.length, 3);
}

// Perfect separation [0, 0, 20, 20] with r_xx = 1 => m_i in {0, 1}, p_0 = 1, p_c = 0.5, kappa_S = 1
const perf = computeSubkoviakSingleAdmin({ scores: [0, 0, 20, 20], itemCount: 20, cutScore: 10, reliability: 1 });
assert.equal(perf.ok, true);
if (perf.ok) {
  assert.ok(Math.abs(perf.p0 - 1) < 1e-12);
  assert.ok(Math.abs(perf.pc - 0.5) < 1e-12);
  assert.ok(Math.abs(perf.kappaS - 1) < 1e-12);
}

// Degenerate p_c = 1 rejected cleanly
assert.equal(computeSubkoviakSingleAdmin({ scores: [20, 20], itemCount: 20, cutScore: 10, reliability: 1 }).ok, false);
assert.equal(computeSubkoviakSingleAdmin({ scores: [5, 25], itemCount: 20, cutScore: 10, reliability: 0.8 }).ok, false);
assert.equal(parseSubkoviakScoresText("15").ok, false);
console.log("ok   subkoviak-single-admin tests passed");
