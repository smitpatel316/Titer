import assert from "node:assert/strict";
import { computePowerWilcoxonNoether, parseStrictFinite } from "../src/stats/column/power-wilcoxon-noether";

assert.equal(parseStrictFinite("0.7"), 0.7);
assert.equal(parseStrictFinite(" "), null);
const r = computePowerWilcoxonNoether({ pSuperiority: 0.7, ratio: 1, alpha: 0.05, power: 0.8 });
assert.ok(r.ok && r.n1 === 33 && r.n2 === 33 && r.nTotal === 66);
assert.ok(!computePowerWilcoxonNoether({ pSuperiority: 0.5 }).ok);
assert.ok(!computePowerWilcoxonNoether({ pSuperiority: 1.0 }).ok);
assert.ok(!computePowerWilcoxonNoether({ pSuperiority: 0.7, ratio: 0 }).ok);
console.log("1/1 power-wilcoxon-noether tests passed.");
