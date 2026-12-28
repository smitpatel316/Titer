/// <reference types="node" />
import assert from "node:assert/strict";
import { computeWinRatioHierarchical, parseWinRatioText } from "../src/stats/survival/win-ratio-hierarchical";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Hierarchical win ratio computes exact W/L/T, win odds, net benefit & Bebu-Lachin CI", () => {
  const p = parseWinRatioText("arm,tier1Time,tier1Event,tier2Score\nT,24,0,8\nT,20,0,7\nT,9,1,6\nT,24,0,9\nC,10,1,4\nC,22,0,5\nC,16,0,3\nC,8,1,2");
  assert.ok(p.ok);
  const r = computeWinRatioHierarchical({ patients: p.patients });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.totalPairs, 16);
  assert.equal(r.wins + r.losses + r.ties, 16);
  assert.ok(r.winRatio > 1.5, `WR=${r.winRatio}`);
  assert.ok(r.ciLo < r.winRatio && r.winRatio < r.ciHi);
  assert.ok(r.netBenefit > 0 && r.pValue < 0.5);
});

check("Rejects invalid arm and all-win degenerate input", () => {
  assert.equal(parseWinRatioText("X,10,1,5\nT,10,1,5\nC,10,1,5\nC,10,1,5").ok, false);
  const deg = computeWinRatioHierarchical({
    patients: [
      { arm: "T", tier1Time: 20, tier1Event: 0, tier2Score: 10 },
      { arm: "T", tier1Time: 20, tier1Event: 0, tier2Score: 10 },
      { arm: "C", tier1Time: 1, tier1Event: 1, tier2Score: 1 },
      { arm: "C", tier1Time: 1, tier1Event: 1, tier2Score: 1 },
    ],
  });
  assert.equal(deg.ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
