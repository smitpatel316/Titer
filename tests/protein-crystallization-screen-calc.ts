import assert from "node:assert/strict";
import { computeDropEquilibration, computeReservoirDilution, computeCryoprotectantAddition } from "../src/lib/protein-crystallization-screen-calc";

const d = computeDropEquilibration({ proteinStockMgMl: 10, proteinVolUl: 1, reservoirVolUl: 1 });
assert.ok(d.ok && d.initialProteinMgMl === 5 && d.equilibratedProteinMgMl === 10 && d.concentrationFactor === 2);
const r = computeReservoirDilution({ stockPct: 40, targetPct: 20, finalVolUl: 1000 });
assert.ok(r.ok && r.stockVolUl === 500 && r.bufferVolUl === 500);
const c = computeCryoprotectantAddition({ dropVolUl: 2, targetPct: 25, stockPct: 50 });
assert.ok(c.ok && c.cryoVolUl === 2 && c.finalVolUl === 4);
assert.ok(!computeCryoprotectantAddition({ dropVolUl: 2, targetPct: 50, stockPct: 50 }).ok);
console.log("1/1 protein-crystallization-screen-calc tests passed.");
