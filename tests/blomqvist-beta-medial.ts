import assert from "node:assert/strict";
import { computeBlomqvistBetaMedial, parseBlomqvistPairsText } from "../src/stats/column/blomqvist-beta-medial";

const p = parseBlomqvistPairsText("1 2\n2 3\n3 4\n4 5\n5 6\n6 7\n7 8\n8 9");
assert.ok(p.ok);
const r = computeBlomqvistBetaMedial(p);
assert.ok(
  r.ok &&
    r.nTotal === 8 &&
    r.nEff === 8 &&
    r.concordant === 8 &&
    r.discordant === 0 &&
    Math.abs(r.beta - 1) < 1e-9 &&
    Math.abs(r.se - 1 / Math.sqrt(8)) < 1e-9 &&
    Math.abs(r.zScore - Math.sqrt(8)) < 1e-9 &&
    r.pValue < 0.01,
);
assert.ok(!parseBlomqvistPairsText("1 2\n2 3\n3 4\n4 5\n5 6").ok);
assert.ok(!parseBlomqvistPairsText("1 2\n2 NaN\n3 4\n4 5\n5 6\n6 7").ok);
assert.ok(!computeBlomqvistBetaMedial({ x: [5, 5, 5, 5, 5, 5], y: [5, 5, 5, 5, 5, 5] }).ok);
console.log("1/1 blomqvist-beta-medial tests passed.");
