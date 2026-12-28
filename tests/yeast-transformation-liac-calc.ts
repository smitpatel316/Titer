import assert from "node:assert/strict";
import { computeCfuEfficiencyLib, computeLiAcPegMix, computeOd600HarvestPrep } from "../src/lib/yeast-transformation-liac-calc";

const m = computeLiAcPegMix({ reactions: 6, overagePct: 10 });
assert.ok(m.ok && Math.abs(m.totalUl - 326 * 6.6) < 0.01);
const h = computeOd600HarvestPrep({ targetCellsTotal: 1e8, currentOd600: 0.5 });
assert.ok(h.ok && Math.abs(h.harvestVolMl - 20) < 0.01);
const c = computeCfuEfficiencyLib({ colonyCount: 120, dilutionFactor: 100, plateVolUl: 100, totalRecoveryUl: 1000, dnaUg: 1 });
assert.ok(c.ok && Math.abs(c.effCfuPerUg - 1.2e5) < 1);
assert.ok(!computeLiAcPegMix({ reactions: 0 }).ok);
console.log("1/1 yeast-transformation-liac-calc tests passed.");