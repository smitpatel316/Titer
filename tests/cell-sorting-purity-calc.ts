/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCollectionTubeVol, computeDropletPoissonAbort, computeSortTimeYield } from "../src/lib/cell-sorting-purity-calc";

const poi = computeDropletPoissonAbort({ eventRatePerSec: 5000, dropDriveHz: 30000, envelopeDrops: 1.5 });
assert.equal(poi.ok, true);
if (poi.ok) assert.ok(poi.purityAbortRatePct > 15 && poi.purityAbortRatePct < 30);
const st = computeSortTimeYield({ targetPopulationPct: 5, desiredCells: 500000, eventRatePerSec: 5000, efficiencyPct: 80 });
assert.equal(st.ok && Math.abs(st.effectiveRatePerSec - 200) < 1e-9, true);
const col = computeCollectionTubeVol({ nozzleUm: 100, sortedCells: 1000000, catchBufferUl: 500 });
assert.equal(col.ok && Math.abs(col.finalVolumeMl - 3.6) < 1e-9, true);
console.log("1/1 cell-sorting-purity-calc tests passed.");
