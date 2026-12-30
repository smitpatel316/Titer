import assert from "node:assert/strict";
import {
  computeValproateAlbuminAdjust,
  computeValproateFreeFraction,
  computeValproateLoadingDose,
  parseStrictFinite,
} from "../src/lib/valproate-free-fraction-pk-calc";

assert.equal(parseStrictFinite("80"), 80);
assert.equal(parseStrictFinite("  "), null);
const ff = computeValproateFreeFraction({ freeMcgMl: 10, totalMcgMl: 80 });
assert.ok(ff.ok && Math.abs(ff.freeFractionPct - 12.5) < 1e-9 && ff.clinicalStatus.startsWith("Therapeutic"));
const adj = computeValproateAlbuminAdjust({ totalMcgMl: 80, albuminGDl: 2.5 });
assert.ok(adj.ok && Math.abs(adj.adjustedTotalMcgMl - 128) < 1e-9);
const ld = computeValproateLoadingDose({ weightKg: 70, targetMcgMl: 80, currentMcgMl: 0 });
assert.ok(ld.ok && ld.loadingDoseMg === 840);
assert.ok(!computeValproateFreeFraction({ freeMcgMl: 90, totalMcgMl: 80 }).ok);
assert.ok(!computeValproateLoadingDose({ weightKg: 0 }).ok);
console.log("1/1 valproate-free-fraction-pk-calc tests passed.");
