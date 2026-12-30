import assert from "node:assert/strict";
import { computeClsiEp16Uncertainty, parseStrictFinite } from "../src/stats/column/clsi-ep16-uncertainty";

assert.equal(parseStrictFinite("5.0"), 5.0);
assert.equal(parseStrictFinite(" "), null);
const r = computeClsiEp16Uncertainty({
  cvI: 5.0,
  cvG: 10.0,
  teaPct: 15.0,
  measuredCv: 2.0,
  measuredBiasPct: 1.5,
});
assert.ok(
  r.ok &&
    Math.abs(r.desirableCvPct - 2.5) < 1e-9 &&
    Math.abs(r.desirableBiasPct - 0.25 * Math.sqrt(125)) < 1e-9 &&
    Math.abs(r.sigmaMetric - 6.75) < 1e-9 &&
    r.tier.includes("World-Class"),
);
assert.ok(!computeClsiEp16Uncertainty({ cvI: 0, cvG: 10, teaPct: 15, measuredCv: 2, measuredBiasPct: 1 }).ok);
assert.ok(!computeClsiEp16Uncertainty({ cvI: 5, cvG: 10, teaPct: 15, measuredCv: 0, measuredBiasPct: 1 }).ok);
console.log("1/1 clsi-ep16-uncertainty tests passed.");
