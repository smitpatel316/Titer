/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBsaOncologyDose, computeCalvertCarboplatin, computePediatricMaturation } from "../src/lib/pediatric-bsa-dosing-calc";

const bsa = computeBsaOncologyDose({ heightCm: 175, weightKg: 70, doseMgM2: 100 });
assert.equal(bsa.ok, true);
if (bsa.ok) assert.ok(bsa.bsaMostellerM2 > 1.8 && bsa.bsaMostellerM2 < 1.9);
const cal = computeCalvertCarboplatin({ targetAuc: 5, gfrMlMin: 150, maxGfrCap: 125 });
assert.equal(cal.ok && cal.carboplatinDoseMg, 750);
const ped = computePediatricMaturation({ adultCl: 10, childWeightKg: 10, pmaWeeks: 47.7 });
assert.equal(ped.ok, true);
if (ped.ok) assert.ok(Math.abs(ped.maturationFactor - 0.5) < 1e-9);
assert.equal(computeBsaOncologyDose({ heightCm: 0, weightKg: 70, doseMgM2: 100 }).ok, false);
console.log("1/1 pediatric-bsa-dosing-calc tests passed.");
