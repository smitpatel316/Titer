import assert from "node:assert/strict";
import { computeClsiEp26LotReagentVerif, parseEp26PairsText } from "../src/stats/xy/clsi-ep26-lot-reagent-verif";

const p = parseEp26PairsText("100 100.8\n120 120.5\n140 141.1\n160 160.2\n180 180.9");
assert.ok(p.ok);
const passRes = computeClsiEp26LotReagentVerif({ pairs: p.pairs, criticalDiff: 5, repeatabilitySd: 1 });
assert.ok(passRes.ok && passRes.pass && Math.abs(passRes.meanDiff - 0.7) < 1e-9);
const failRes = computeClsiEp26LotReagentVerif({ pairs: p.pairs, criticalDiff: 0.5, repeatabilitySd: 0 });
assert.ok(failRes.ok && !failRes.pass);
assert.ok(!parseEp26PairsText("10 10\n20 20").ok);
assert.ok(!computeClsiEp26LotReagentVerif({ pairs: p.pairs, criticalDiff: 0 }).ok);
console.log("1/1 clsi-ep26-lot-reagent-verif tests passed.");
