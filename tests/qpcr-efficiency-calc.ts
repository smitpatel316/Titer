import assert from "node:assert/strict";
import { computeQpcrEfficiency, parseStandardsText } from "../src/lib/qpcr-efficiency-calc";
let passed = 0;
// Slope -1/log10(2) is exactly 100% efficiency (doubling per cycle).
const exact = computeQpcrEfficiency({ slope: -1 / Math.log10(2) });
assert.equal(exact.ok, true);
if (exact.ok) {
  assert.ok(Math.abs(exact.efficiencyPct - 100) < 1e-9);
  assert.ok(Math.abs(exact.foldPerCycle - 2) < 1e-12);
  assert.equal(exact.withinBand, true);
}
passed++;
// Exact standard line Ct = 35 - 3.3219 * log10(qty).
const standards = [6, 5, 4, 3, 2, 1].map((log10Qty) => ({ log10Qty, ct: 35 - 3.3219 * log10Qty }));
const fit = computeQpcrEfficiency({ standards });
assert.equal(fit.ok, true);
if (fit.ok) {
  assert.ok(Math.abs(fit.slope + 3.3219) < 1e-9);
  assert.ok(Math.abs((fit.rSquared ?? 0) - 1) < 1e-12);
  assert.ok(Math.abs(fit.efficiencyPct - 100) < 0.01);
}
passed++;
assert.equal(computeQpcrEfficiency({ slope: 3.3 }).ok, false);
assert.equal(computeQpcrEfficiency({ standards: standards.slice(0, 2) }).ok, false);
assert.equal(parseStandardsText("1, x").ok, false);
passed++;
console.log(`qpcr-efficiency-calc: ${passed}/3 checks passed`);
