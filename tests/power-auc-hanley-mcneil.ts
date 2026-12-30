import assert from "node:assert/strict";
import { computePowerAucHanleyMcneil, parseStrictFinite } from "../src/stats/column/power-auc-hanley-mcneil";

assert.equal(parseStrictFinite("0.75"), 0.75);
assert.equal(parseStrictFinite(" "), null);
const r = computePowerAucHanleyMcneil({ auc0: 0.5, auc1: 0.75, ratio: 1, alpha: 0.05, power: 0.8 });
assert.ok(r.ok && r.nPos === 20 && r.nNeg === 20 && r.nTotal === 40 && r.achievedDiff <= 0.25);
assert.ok(!computePowerAucHanleyMcneil({ auc0: 0.8, auc1: 0.7 }).ok);
assert.ok(!computePowerAucHanleyMcneil({ auc0: 0.4, auc1: 0.7 }).ok);
assert.ok(!computePowerAucHanleyMcneil({ auc0: 0.5, auc1: 0.75, ratio: 0 }).ok);
console.log("1/1 power-auc-hanley-mcneil tests passed.");
