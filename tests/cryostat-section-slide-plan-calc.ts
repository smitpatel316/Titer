import assert from "node:assert/strict";
import {
  computeBlockSectionCount,
  computeBufferWashBatch,
  computeSlideAntibodyVolume,
} from "../src/lib/cryostat-section-slide-plan-calc";

const bs = computeBlockSectionCount({ blockDepthUm: 300, thicknessUm: 10, sectionsPerSlide: 3 });
assert.ok(bs.ok && bs.totalSections === 30 && bs.slidesNeeded === 10);
assert.ok(!computeBlockSectionCount({ blockDepthUm: 5, thicknessUm: 10 }).ok);

const ab = computeSlideAntibodyVolume({ slides: 10, volPerSlideUl: 100, dilutionDenom: 100, overagePct: 10 });
assert.ok(ab.ok && Math.abs(ab.totalWorkingVolUl - 1100) < 1e-6 && Math.abs(ab.antibodyStockUl - 11) < 1e-6);

const wb = computeBufferWashBatch({ jarVolMl: 50, washesPerStep: 3, steps: 2, jarCapacitySlides: 10, slides: 15 });
assert.ok(wb.ok && wb.jarsNeeded === 2 && wb.totalWashMl === 600);
console.log("1/1 cryostat-section-slide-plan-calc tests passed.");
