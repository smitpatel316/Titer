import assert from "node:assert/strict";
import { computeClsiEp21TotalAnalyticalErr, parseEp21DiffsText } from "../src/stats/xy/clsi-ep21-total-analytical-err";

const raw = Array.from({ length: 12 }, (_, i) => `${100 + (i % 3) - 1} 100`).join("\n");
const p = parseEp21DiffsText(raw);
assert.ok(p.ok && p.pairs.length === 12);
const r = computeClsiEp21TotalAnalyticalErr({ pairs: p.pairs, teaLimit: 2, mode: "absolute" });
assert.ok(r.ok && r.passed && r.withinPct === 100);

const fail = computeClsiEp21TotalAnalyticalErr({ pairs: p.pairs, teaLimit: 0.5, mode: "percent" });
assert.ok(fail.ok && !fail.passed);
assert.ok(!parseEp21DiffsText("NaN 1\n2 2").ok);
console.log("1/1 clsi-ep21-total-analytical-err tests passed.");
