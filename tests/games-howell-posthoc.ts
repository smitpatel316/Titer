/// <reference types="node" />
import assert from "node:assert/strict";
import { computeGamesHowellPosthoc, parseGamesHowellText } from "../src/stats/column/games-howell-posthoc";

const p = parseGamesHowellText("Ctrl: 10, 12, 11, 9, 13\nLow: 11, 14, 15, 13, 12\nHigh: 22, 28, 25, 31, 24");
assert.equal(p.ok, true);
if (p.ok) {
  const r = computeGamesHowellPosthoc({ groups: p.groups });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.pairs.length, 3);
    const ch = r.pairs.find((x) => x.groupA === "Ctrl" && x.groupB === "High");
    assert.ok(ch && ch.significant && ch.pValue < 0.01);
    assert.ok(r.letters.Ctrl && r.letters.High);
  }
}
assert.equal(parseGamesHowellText("NaN: 1,2\nB: 3,4\nC: 5,6").ok, false);
assert.equal(computeGamesHowellPosthoc({ groups: [{ name: "A", values: [1, 1] }, { name: "B", values: [1, 1] }, { name: "C", values: [2, 3] }] }).ok, false);
console.log("1/1 games-howell-posthoc tests passed.");
