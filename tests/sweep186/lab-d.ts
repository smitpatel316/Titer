// Sweep 186 lane D pins (UNRUN at authoring: code-reading lane, no builds).
import assert from "node:assert/strict";
import { computeCryoemParticleDensity } from "../../src/lib/cryoem-grid-blotting-calc";
import { computePkAccumulationIndex } from "../../src/lib/pk-accumulation-ss-index-calc";
import { computeSpriPegNaclFinal } from "../../src/lib/spri-bead-cleanup-calc";
import { computeReservoirDilution, computeCryoprotectantAddition } from "../../src/lib/protein-crystallization-screen-calc";
import { computeAavGenomeTiter, computeAavCapsidDose } from "../../src/lib/aav-vector-genome-titer-calc";
import { computePlgaLoading, computePlgaHiguchiRelease } from "../../src/lib/plga-microsphere-depot-calc";
import { computeChipWallShear, computeChipOxygenDelivery } from "../../src/lib/organ-chip-perfusion-calc";
import { computeUsp905AcceptanceValue } from "../../src/lib/inhaled-dry-powder-blending-calc";

// Non-finite results must not return ok:true.
assert.ok(!computeAavGenomeTiter({ copiesPerUl: 1e308, dilutionFactor: 10 }).ok);
assert.ok(!computeAavCapsidDose({ doseVgPerKg: 1e308, weightKg: 70, titerVgPerMl: 1e13 }).ok);
assert.ok(!computeCryoemParticleDensity({ concMgMl: 1e300, mwKda: 0.001, iceThicknessNm: 50 }).ok);
assert.ok(!computePkAccumulationIndex({ halfLifeH: 1e18, tauH: 24 }).ok);
assert.ok(!computePlgaHiguchiRelease({ kHPctPerSqrtDay: 1e-200, days: 25 }).ok);
assert.ok(!computeChipOxygenDelivery({ flowUlMin: 1e308, inletO2Um: 200 }).ok);

// Percent inputs above 100 rejected (consistent with DPI/PLGA/ethanol caps).
assert.ok(!computeSpriPegNaclFinal({ ratio: 1, pegStockPct: 200 }).ok);
assert.ok(!computeSpriPegNaclFinal({ ratio: 10 }).ok);
assert.ok(!computeReservoirDilution({ stockPct: 200, targetPct: 150, finalVolUl: 1000 }).ok);
assert.ok(!computeCryoprotectantAddition({ dropVolUl: 2, targetPct: 150, stockPct: 200 }).ok);

// Warnings, not silent acceptance.
const ee = computePlgaLoading({ drugMg: 50, polymerMg: 450, actualLoadingPct: 20 });
assert.ok(ee.ok && ee.encapsulationEfficiencyPct === 200
  && ee.tableData.rows.some((r) => r[0] === "Warning"));
const sq = computeChipWallShear({ flowUlMin: 60, widthMm: 1, heightUm: 900 });
assert.ok(sq.ok && sq.tableData.rows.some((r) => r[0] === "Geometry warning"));
const wide = computeChipWallShear({ flowUlMin: 60, widthMm: 1, heightUm: 100 });
assert.ok(wide.ok && !wide.tableData.rows.some((r) => r[0] === "Geometry warning"));

// USP <905> stage-2 range rule (pre-emptive 7231746e) still holds:
// AV passes but one unit outside 75-125% of M must fail at n=30.
const units = [...Array(29).fill(100), 130];
const u = computeUsp905AcceptanceValue({ unitsPctLabel: units });
assert.ok(u.ok && u.acceptanceValue <= 15 && !u.passesStage1);
console.log("sweep186 lab-d pins passed.");
