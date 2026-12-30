import assert from "node:assert/strict";
import {
  computeVisiumReadBudget,
  computeVisiumSpotCoverage,
  computeVisiumTissueArea,
  parseStrictFinite,
} from "../src/lib/spatial-visium-spot-calc";

assert.equal(parseStrictFinite("25"), 25);
assert.equal(parseStrictFinite(""), null);
const cov = computeVisiumSpotCoverage({ tissueAreaMm2: 25 });
assert.ok(cov.ok && cov.estimatedSpots === 2954);
const rd = computeVisiumReadBudget({ spotsUnderTissue: 2500 });
assert.ok(rd.ok && Math.abs(rd.totalReadsM - 125) < 1e-9);
const area = computeVisiumTissueArea({ tissueWidthMm: 6.5, tissueHeightMm: 6.5 });
assert.ok(area.ok && Math.abs(area.areaMm2 - 42.25) < 1e-9 && Math.abs(area.pctOfCapture - 100) < 1e-9);
assert.ok(!computeVisiumSpotCoverage({ tissueAreaMm2: 0 }).ok);
assert.ok(!computeVisiumReadBudget({ spotsUnderTissue: 0 }).ok);
console.log("1/1 spatial-visium-spot-calc tests passed.");
