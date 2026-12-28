import assert from "node:assert/strict";
import { computeHarvestYieldQc, computeMoiVirusInoculum, computeSf9CultureSplit } from "../src/lib/baculovirus-sf9-expression-calc";

const m = computeMoiVirusInoculum({ cultureVolMl: 500, cellDensityMPerMl: 2, targetMoi: 2, virusTiterPfuPerMl: 1e8 });
assert.ok(m.ok && Math.abs(m.virusVolMl - 20) < 0.01);
const s = computeSf9CultureSplit({ currentDensityMPerMl: 4, targetDensityMPerMl: 0.8, targetVolMl: 500 });
assert.ok(s.ok && Math.abs(s.seedVolMl - 100) < 0.01);
const y = computeHarvestYieldQc({ purifiedMg: 15, cultureVolL: 0.5, harvestDensityMPerMl: 2 });
assert.ok(y.ok && Math.abs(y.yieldMgPerL - 30) < 0.01);
assert.ok(!computeMoiVirusInoculum({ cultureVolMl: -1, cellDensityMPerMl: 2, targetMoi: 2, virusTiterPfuPerMl: 1e8 }).ok);
console.log("1/1 baculovirus-sf9-expression-calc tests passed.");