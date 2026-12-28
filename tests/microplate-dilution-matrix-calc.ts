/// <reference types="node" />
import assert from "node:assert/strict";
import { computeCheckerboard2d, computeDoseSeriesStock, computePlateDeadVolume } from "../src/lib/microplate-dilution-matrix-calc";

const cb = computeCheckerboard2d({ rows: 8, cols: 12, topConcA: 64, topConcB: 32, foldA: 2, foldB: 2, wellVolumeUl: 100, micAAlone: 16, micBAlone: 8, comboConcA: 2, comboConcB: 1 });
assert.equal(cb.ok, true);
if (cb.ok) {
  assert.equal(cb.fici, 0.25);
  assert.equal(cb.verdict, "Synergy");
}
const dsFail = computeDoseSeriesStock({ masterStockMm: 1, topConcUm: 100, foldFactor: 2, nPoints: 8, finalWellVolUl: 100, maxDmsoPct: 0.5 });
assert.equal(dsFail.ok, false);
const dsOk = computeDoseSeriesStock({ masterStockMm: 10, topConcUm: 10, foldFactor: 3, nPoints: 8, finalWellVolUl: 100, maxDmsoPct: 0.5 });
assert.equal(dsOk.ok, true);
const dv = computePlateDeadVolume({ plateCount: 2, wellsPerPlate: 96, dispenseUl: 50, deadVolumeMl: 2, overagePct: 10, stockFactorX: 10 });
assert.equal(dv.ok, true);
if (dv.ok) assert.ok(Math.abs(dv.totalWithDeadAndOverageMl - 12.76) < 1e-6);
console.log("1/1 microplate-dilution-matrix-calc tests passed.");
