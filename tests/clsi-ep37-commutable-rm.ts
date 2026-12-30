import assert from "node:assert/strict";
import { computeClsiEp37CommutableRm, parseEp37PairsText } from "../src/stats/xy/clsi-ep37-commutable-rm";

const raw = "10 10.2\n20 19.8\n30 30.3\n40 39.7\n50 50.1\n60 60.2\n70 69.8\n80 80.1\n90 89.9\n100 100.2";
const p = parseEp37PairsText(raw);
assert.ok(p.ok);
const okRes = computeClsiEp37CommutableRm({ pairs: p.pairs, xRm: 50, yRm: 50.3, maxAllowableC: 2 });
assert.ok(okRes.ok && okRes.verdict === "COMMUTABLE" && Math.abs(okRes.diffInBias - 0.27) < 1e-6);
const badRes = computeClsiEp37CommutableRm({ pairs: p.pairs, xRm: 50, yRm: 55, maxAllowableC: 2 });
assert.ok(badRes.ok && badRes.verdict === "NON-COMMUTABLE");
const incRes = computeClsiEp37CommutableRm({ pairs: p.pairs, xRm: 50, yRm: 52, maxAllowableC: 2 });
assert.ok(incRes.ok && incRes.verdict === "INCONCLUSIVE");
assert.ok(!parseEp37PairsText("1 1\n2 2").ok);
console.log("1/1 clsi-ep37-commutable-rm tests passed.");
