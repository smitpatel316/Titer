import assert from "node:assert/strict";
import { computeBeadSlurryCapacity, computeElutionLaemmliPrep, computeLysateInputScale } from "../src/lib/immunoprecipitation-bead-calc";

const b = computeBeadSlurryCapacity({ antibodyUg: 5, capacityUgPerUlBeads: 0.5, slurryPct: 50 });
assert.ok(b.ok && b.settledBeadUl === 10 && b.slurryVolUl === 20);
const l = computeLysateInputScale({ targetProteinUg: 500, lysateConcUgUl: 2.5, targetTotalVolUl: 500 });
assert.ok(l.ok && l.lysateVolUl === 200 && l.lysisBufferTopUpUl === 300);
const e = computeElutionLaemmliPrep({ finalVolUl: 40, stockX: 4, finalX: 2 });
assert.ok(e.ok && e.stockVolUl === 20 && e.waterOrBufferUl === 20);
assert.ok(!computeBeadSlurryCapacity({ antibodyUg: 0 }).ok);
console.log("1/1 immunoprecipitation-bead-calc tests passed.");
