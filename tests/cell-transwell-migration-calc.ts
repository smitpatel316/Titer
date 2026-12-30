import assert from "node:assert/strict";
import {
  computeInvasionIndexPct,
  computeTeerOhmCm2,
  computeTranswellSeedDensity,
} from "../src/lib/cell-transwell-migration-calc";

const s = computeTranswellSeedDensity({ targetDensityPerCm2: 100000, stockCellsPerMl: 1e6, areaCm2: 0.33, insertVolUl: 200, replicates: 4 });
assert.ok(s.ok && Math.abs(s.cellsPerInsert - 33000) < 1e-6 && Math.abs(s.stockVolUl - 33) < 1e-6);
assert.ok(!computeTranswellSeedDensity({ targetDensityPerCm2: 1e7, stockCellsPerMl: 1e6, areaCm2: 0.33, insertVolUl: 200 }).ok);

const inv = computeInvasionIndexPct({ invadedCells: 45, migratedCells: 150 });
assert.ok(inv.ok && Math.abs(inv.invasionIndexPct - 30) < 1e-6);
assert.ok(!computeInvasionIndexPct({ invadedCells: 10, migratedCells: 0 }).ok);

const t = computeTeerOhmCm2({ rSampleOhm: 1200, rBlankOhm: 200, areaCm2: 0.33 });
assert.ok(t.ok && Math.abs(t.teerOhmCm2 - 330) < 1e-6 && t.barrierTier.startsWith("Moderate"));
console.log("1/1 cell-transwell-migration-calc tests passed.");
