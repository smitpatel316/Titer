import assert from "node:assert/strict";
import { computeC18StageTipLoad, computeDttIaaAlkylation, computeTrypsinRatioPrep } from "../src/lib/digestion-trypsin-proteomics-calc";

const t = computeTrypsinRatioPrep({ proteinUg: 100 });
assert.ok(t.ok && Math.abs(t.trypsinUg - 2) < 1e-6 && Math.abs(t.stockVolUl - 4) < 1e-6);
const d = computeDttIaaAlkylation({ sampleVolUl: 100 });
assert.ok(d.ok && Math.abs(d.dttVolUl - (100 * 10) / 490) < 1e-9); // exact dilution V=base*F/(S-F) (sweep194)
const s = computeC18StageTipLoad({ peptideUg: 25, capacityPerDiskUg: 10 });
assert.ok(s.ok && s.disksNeeded === 3);
assert.ok(!computeTrypsinRatioPrep({ proteinUg: -5 }).ok);
console.log("1/1 digestion-trypsin-proteomics-calc tests passed.");
