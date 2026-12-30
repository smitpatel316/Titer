import assert from "node:assert/strict";
import {
  computeDnaseTitrationDilution,
  computeFootprintingSpecificActivity,
  computeFootprintProtection,
  parseStrictFinite,
} from "../src/lib/dna-footprinting-dnase-calc";

assert.equal(parseStrictFinite("200000"), 200000);
assert.equal(parseStrictFinite(""), null);
const act = computeFootprintingSpecificActivity({ countsCpm: 200000, probeFmol: 100 });
assert.ok(act.ok && Math.abs(act.cpmPerFmol - 2000) < 1e-9 && Math.abs(act.cpmPerPmol - 2e6) < 1e-6);
const dil = computeDnaseTitrationDilution({ stockUnitsPerUl: 2, targetUnitsPerRxn: 0.04 });
assert.ok(dil.ok && Math.abs(dil.workingUnitsPerUl - 0.02) < 1e-9 && Math.abs(dil.dilutionFactor - 100) < 1e-9);
const prot = computeFootprintProtection({ unboundBand: 1000, boundBand: 250 });
assert.ok(prot.ok && Math.abs(prot.protectionPct - 75) < 1e-9 && Math.abs(prot.fractionalOccupancy - 0.75) < 1e-9);
assert.ok(!computeFootprintingSpecificActivity({ countsCpm: 100, probeFmol: 0 }).ok);
assert.ok(!computeDnaseTitrationDilution({ stockUnitsPerUl: 0, targetUnitsPerRxn: 0.04 }).ok);
assert.ok(!computeFootprintProtection({ unboundBand: 100, boundBand: 150 }).ok);
console.log("1/1 dna-footprinting-dnase-calc tests passed.");
