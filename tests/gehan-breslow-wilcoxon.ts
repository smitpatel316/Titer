import assert from "node:assert/strict";
import { computeGehanBreslowWilcoxon, parseGehanBreslowText } from "../src/stats/column/gehan-breslow-wilcoxon";

const p = parseGehanBreslowText("2 1 0\n4 1 0\n5 1 0\n6 0 0\n8 1 1\n10 1 1\n12 0 1\n14 1 1");
assert.equal(p.ok, true);
const r = computeGehanBreslowWilcoxon(p);
assert.equal(r.ok, true);
assert.equal(r.events, 6);
assert.ok(r.chi2 > 3);
assert.equal(parseGehanBreslowText("1 1 0\n2 1 1").ok, false);
console.log("ok   gehan-breslow-wilcoxon tests passed");
