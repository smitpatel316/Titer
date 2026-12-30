import assert from "node:assert/strict";
import { computeClsiEp14Commutability, parseEp14PairsText } from "../src/stats/xy/clsi-ep14-commutability";

const raw = "10 10.2\n20 19.8\n30 30.5\n40 39.6\n50 50.1\n60 60.4\n70 69.5\n80 80.3\n90 89.7\n100 100.2";
const p = parseEp14PairsText(raw);
assert.ok(p.ok);
const okRes = computeClsiEp14Commutability({ pairs: p.pairs, xRm: 55, yRm: 55.2 });
assert.ok(okRes.ok && okRes.commutable && Math.abs(okRes.yPredicted - 55.0) < 0.5);
const badRes = computeClsiEp14Commutability({ pairs: p.pairs, xRm: 55, yRm: 70 });
assert.ok(badRes.ok && !badRes.commutable);
assert.ok(!parseEp14PairsText("1 1\n2 2").ok);
assert.ok(!computeClsiEp14Commutability({ pairs: p.pairs, xRm: -1, yRm: 10, logTransform: true }).ok);
console.log("1/1 clsi-ep14-commutability tests passed.");
