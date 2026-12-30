import assert from "node:assert/strict";
import {
  computeLibraryScreenCoverage,
  computeThreeAtTitration,
  computeY2hMatingEfficiency,
} from "../src/lib/yeast-two-hybrid-mating-calc";

const m = computeY2hMatingEfficiency({ diploidsPerMl: 5e6, baitPerMl: 1e8, preyPerMl: 5e7 });
assert.ok(m.ok && Math.abs(m.matingEfficiencyPct - 10) < 1e-6);

const cov = computeLibraryScreenCoverage({ totalDiploidsScreened: 3e6, libraryComplexity: 1e6 });
assert.ok(cov.ok && Math.abs(cov.foldCoverage - 3) < 1e-6 && cov.probPresentPct > 95);

const tat = computeThreeAtTitration({ targetMm: 10, stockMm: 1000, plateVolMl: 25 });
assert.ok(tat.ok && Math.abs(tat.stockVolUl - 250) < 1e-6);
assert.ok(!computeThreeAtTitration({ targetMm: 2000, stockMm: 1000 }).ok);
console.log("1/1 yeast-two-hybrid-mating-calc tests passed.");
