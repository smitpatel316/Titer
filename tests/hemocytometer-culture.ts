import assert from "node:assert/strict";
import {
  computeCryoVials,
  computeHemocytometer,
  computePassageSplit,
  parseCountList,
  parseStrictFinite,
} from "../src/lib/hemocytometer-culture";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Neubauer count computes exact live cells/mL, viability, and flags uneven CV", () => {
  const res = computeHemocytometer({
    liveCounts: [48, 52, 50, 50],
    deadCounts: [2, 3, 2, 3],
    dilutionFactor: 2,
    totalVolumeMl: 10,
  });
  assert.ok(res.ok);
  assert.ok(Math.abs(res.liveCellsPerMl - 1e6) < 1e-6);
  assert.ok(Math.abs(res.viabilityPct - (200 / 210) * 100) < 1e-9);
  assert.equal(res.unevenLoadingWarning, false);

  const uneven = computeHemocytometer({
    liveCounts: [10, 90, 10, 90],
    deadCounts: [0, 0, 0, 0],
    dilutionFactor: 2,
    totalVolumeMl: 5,
  });
  assert.ok(uneven.ok);
  assert.equal(uneven.unevenLoadingWarning, true);
});

check("passage split calculates T-75 volumes and rejects over-dilute stock", () => {
  const s = computePassageSplit({
    stockLiveCellsPerMl: 1e6,
    targetDensityPerCm2: 1e4,
    vesselAreaCm2: 75,
    vesselCount: 3,
    mediaPerVesselMl: 15,
    safetyMarginPct: 10,
  });
  assert.ok(s.ok);
  assert.ok(Math.abs(s.stockVolPerVesselMl - 0.75) < 1e-12);
  assert.ok(Math.abs(s.diluentPerVesselMl - 14.25) < 1e-12);
  assert.ok(Math.abs(s.masterStockMl - 2.475) < 1e-12);

  const low = computePassageSplit({
    stockLiveCellsPerMl: 1e4,
    targetDensityPerCm2: 1e4,
    vesselAreaCm2: 75,
    vesselCount: 1,
    mediaPerVesselMl: 15,
    safetyMarginPct: 0,
  });
  assert.equal(low.ok, false);
});

check("cryopreservation computes 5 vials, 0.50 mL DMSO, and rejects insufficient cells", () => {
  const c = computeCryoVials({
    totalLiveCells: 1e7,
    cellsPerVial: 2e6,
    volumePerVialMl: 1.0,
    dmsoPct: 10,
  });
  assert.ok(c.ok);
  assert.equal(c.numVials, 5);
  assert.ok(Math.abs(c.dmsoVolMl - 0.5) < 1e-12);
  assert.ok(Math.abs(c.baseMediaVolMl - 4.5) < 1e-12);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(parseCountList("10, 2.5"), null);
  assert.equal(computeCryoVials({ totalLiveCells: 1e5, cellsPerVial: 2e6, volumePerVialMl: 1, dmsoPct: 10 }).ok, false);
});

console.log(`hemocytometer-culture: ${passed} passed`);
