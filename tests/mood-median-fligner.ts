/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMoodMedianFligner, parseMoodGroupsText } from "../src/stats/column/mood-median-fligner";

const p = parseMoodGroupsText("A: 10, 12, 11, 9, 13\nB: 15, 22, 18, 25, 20\nC: 11, 14, 13, 12, 15");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeMoodMedianFligner({ groups: p.groups });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.ok(r.moodChi2 > 5 && r.moodP < 0.1 && r.flignerChi2 >= 0);
  }
}
assert.equal(parseMoodGroupsText("NaN: 1,2\nB: 3,4").ok, false);
console.log("1/1 mood-median-fligner tests passed.");
