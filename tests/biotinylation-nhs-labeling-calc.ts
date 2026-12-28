import assert from "node:assert/strict";
import { computeDyeDolA280, computeHabaBiotinDol, computeNhsReagentExcess } from "../src/lib/biotinylation-nhs-labeling-calc";

const n = computeNhsReagentExcess({ proteinMg: 2, proteinMwKda: 150, molarExcess: 20, reagentStockMm: 10 });
assert.ok(n.ok && n.reagentUl > 20 && n.reagentUl < 30);
const h = computeHabaBiotinDol({ a500Before: 0.9, a500After: 0.22, proteinConcMgMl: 1, proteinMwKda: 150 });
assert.ok(h.ok && h.dol > 1);
const d = computeDyeDolA280({ a280: 1.0, aMax: 0.45, epsProtein: 210000, epsDye: 150000, correctionFactor: 0.08 });
assert.ok(d.ok && d.dol > 0.5 && d.dol < 1);
assert.ok(!computeHabaBiotinDol({ a500Before: 0.2, a500After: 0.9, proteinConcMgMl: 1, proteinMwKda: 150 }).ok);
console.log("1/1 biotinylation-nhs-labeling-calc tests passed.");