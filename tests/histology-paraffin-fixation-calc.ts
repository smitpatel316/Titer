import assert from "node:assert/strict";
import {
  computeEthanolDehydrationSeries,
  computeFormalinFixationTime,
  computeParaffinBlockTrimYield,
  parseStrictFinite,
} from "../src/lib/histology-paraffin-fixation-calc";

assert.equal(parseStrictFinite("4"), 4);
assert.equal(parseStrictFinite(""), null);
const fx = computeFormalinFixationTime({ thicknessMm: 4, tissueVolMl: 2, penetrationMmHr: 1 });
assert.ok(fx.ok && fx.minFixationHr === 2 && fx.recommendedFixativeMl === 20);
const et = computeEthanolDehydrationSeries({ targetPct: 70, totalVolMl: 500 });
assert.ok(et.ok && et.ethanol100Ml === 350 && et.waterMl === 150);
const pr = computeParaffinBlockTrimYield({ tissueDepthMm: 2, sectionThicknessUm: 5, sectionsPerSlide: 2 });
assert.ok(pr.ok && pr.totalSections === 400 && pr.slidesNeeded === 200);
assert.ok(!computeEthanolDehydrationSeries({ targetPct: 120, totalVolMl: 500 }).ok);
assert.ok(!computeParaffinBlockTrimYield({ tissueDepthMm: 2, sectionsPerSlide: 1.5 }).ok);
console.log("1/1 histology-paraffin-fixation-calc tests passed.");
