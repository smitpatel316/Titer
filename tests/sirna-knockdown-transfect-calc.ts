import assert from "node:assert/strict";
import { computeKnockdownPctDdct, computeLipidRnaRatioPrep, computeSirnaStockNmMix } from "../src/lib/sirna-knockdown-transfect-calc";

const m = computeSirnaStockNmMix({ finalNm: 25, wellVolMl: 0.5, wells: 12, stockUm: 10, overagePct: 10 });
assert.ok(m.ok && Math.abs(m.totalSirnaPmol - 165) < 1e-6 && Math.abs(m.stockVolUl - 16.5) < 1e-6);
const l = computeLipidRnaRatioPrep({ sirnaPmol: 10, wells: 12 });
assert.ok(l.ok && Math.abs(l.lipidUl - 36) < 1e-6);
const k = computeKnockdownPctDdct({ dCtTreated: 3.2, dCtControl: 0.2 });
assert.ok(k.ok && Math.abs(k.knockdownPct - 87.5) < 1e-6);
assert.ok(!computeSirnaStockNmMix({ finalNm: 0, wellVolMl: 0.5, wells: 12 }).ok);
console.log("1/1 sirna-knockdown-transfect-calc tests passed.");
