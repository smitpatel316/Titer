/// <reference types="node" />
import assert from "node:assert/strict";
import { computeVanDerWaerdenRank, parseVdwGroupsText } from "../src/stats/column/van-der-waerden-rank";

const p = parseVdwGroupsText("Ctrl: 10, 11, 12, 9, 11\nLow: 14, 15, 13, 16, 15\nHigh: 21, 24, 22, 20, 23");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeVanDerWaerdenRank({ groups: p.groups });
  assert.equal(r.ok, true);
  if (r.ok) assert.ok(r.t1Stat > 8 && r.pValue < 0.02 && r.pairs.length === 3);
}
assert.equal(parseVdwGroupsText("NaN: 1,2\nB: 3,4\nC: 5,6").ok, false);
console.log("1/1 van-der-waerden-rank tests passed.");
