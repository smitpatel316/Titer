import assert from "node:assert/strict";
import { computeKendallTauAExact, parseKendallTauAPairsText } from "../src/stats/column/kendall-tau-a-exact";

const p = parseKendallTauAPairsText("1 2\n2 4\n3 5\n4 7\n5 9\n6 11\n7 13\n8 15");
assert.ok(p.ok);
const r = computeKendallTauAExact(p);
assert.ok(
  r.ok &&
    r.n === 8 &&
    r.concordant === 28 &&
    r.discordant === 0 &&
    Math.abs(r.tauA - 1) < 1e-9 &&
    r.zScore > 3.4 &&
    r.pValue < 0.001,
);
assert.ok(!parseKendallTauAPairsText("1 2\n2 4\n3 5\n4 7").ok);
assert.ok(!parseKendallTauAPairsText("1 2\n2 NaN\n3 5\n4 7\n5 9").ok);
const tied = computeKendallTauAExact({ x: [1, 1, 2, 3, 4], y: [1, 2, 3, 4, 5] });
assert.ok(tied.ok && tied.tiesX === 1 && tied.tauA < 1);
console.log("1/1 kendall-tau-a-exact tests passed.");
